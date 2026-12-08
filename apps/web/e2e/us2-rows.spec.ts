import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { answerWithBoardOfAge, rows, waitForFrames } from './announcements.ts'
import { expect, fixtureGeneratedAt, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { expectTheShippedFace, watchFaces } from './fonts.ts'
import { sharesARow, rectOf } from './header.ts'
import { boardWithLateFourthTimes, rowsKeptAsRecorded, rowsWithALateFourthTime } from './late-fourth-times.ts'
import {
  cellKinds,
  departureCells,
  expectTheByLineView,
  fullRowsShown,
  openFreshBoardAt,
  otherStopsHitAreasOutsideTheirRow,
  rowTo,
  TimeCellKind,
  timesLayoutOf,
} from './row-layout.ts'
import { setTextSize } from './text-size.ts'
import { alsoOnWebkit } from './webkit-tags.ts'

const minimumFullRows = 10
const minimumFreePixels = 10
const sweepStepSeconds = 15
const sweepSteps = 60
const textSizes = Array.from({ length: 21 }, (_, index) => 100 + index * 5)
const busyHubKinds = [
  TimeCellKind.DepartedMark,
  TimeCellKind.Departure,
  TimeCellKind.WalkGate,
  TimeCellKind.Departure,
  TimeCellKind.Departure,
]
const platformOfVessyRow = 'D'
const platformOfVessyLeadTime = 'F'

async function expectOneLineWithRoomToSpare(row: Locator): Promise<void> {
  const layout = await timesLayoutOf(row)
  expect(layout).toMatchObject({ lines: 1, besideDestination: true, withinRow: true })
  expect(layout.freePixels).toBeGreaterThanOrEqual(minimumFreePixels)
}

test.describe('US2 one row per way out', () => {
  test(
    'AS-2.2 gives each row its mode, line code, destination, stop and platform, walking distance and next departures',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)

      const tram12 = rows(page).filter({ hasText: 'Lancy-Bachet' })
      await expect(tram12).toHaveCount(1)
      await expect(tram12).toContainText(t('mode.tram'))
      await expect(tram12).toContainText('12')
      await expect(tram12.locator('.way-out-stop')).toHaveText('Bel-Air')
      await expect(tram12.locator('.platform-sign')).toHaveText(t('departure.platform', { platform: 'E' }))
      await expect(tram12.locator('.way-out-distance')).toHaveText(t('board.walkingDistance', { meters: 10 }))
      await expect(tram12.locator('time')).toHaveCount(3)
    },
  )

  test('AS-2.1 shows each line and direction once, with its next 3 departures and a 4th only when none of them counts', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(rows(page).first()).toBeVisible()
    for (const destination of ['Moillesulaz', 'Lancy-Bachet', 'Bernex-Vailly', 'Meyrin-Gravière', 'Palettes']) {
      await expect(rows(page).filter({ hasText: destination })).toHaveCount(1)
    }

    const tokensPerRow = await rows(page).evaluateAll((items) =>
      items.map((item) =>
        Array.from(item.querySelectorAll('time')).map(
          (time) =>
            time.closest('.departure-token')?.matches('.departure-token-cancelled, .departure-token-too-late') ?? false,
        ),
      ),
    )
    for (const notCounting of tokensPerRow) {
      expect(notCounting.length).toBeLessThanOrEqual(4)
      if (notCounting.length === 4) {
        expect(notCounting).toEqual([true, true, true, false])
      }
    }
  })

  test('AS-2.1 adds, after 3 departures out of reach, the first one the rider can catch (owner decision of 2026-11-21)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    const recordedAt = Date.parse('2026-11-19T06:31:58.301Z')
    await page.clock.setFixedTime(new Date(recordedAt + 18 * 60_000))

    const bus10 = rows(page)
      .filter({ hasText: t('mode.bus') })
      .filter({ hasText: 'Rive' })
    const tokens = bus10.locator('.departure-token')
    await expect(tokens).toHaveCount(4)
    for (const index of [0, 1, 2]) {
      await expect(tokens.nth(index)).toHaveClass(/departure-token-too-late/)
    }

    await expect(tokens.nth(3)).not.toHaveClass(/departure-token-too-late|departure-token-cancelled/)
  })

  test('AS-2.4 shows the Léman Express lines under their public names, once per direction', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinStations)
    await openActivated(page)

    await expect(rows(page).first()).toBeVisible()
    for (const [code, destination] of [
      ['L1', 'Coppet'],
      ['L2', 'Annecy'],
      ['L3', 'St-Gervais'],
      ['L4', 'Annemasse'],
      ['L4', 'Coppet'],
      ['L5', 'La Plaine'],
    ] as const) {
      await expect(rows(page).filter({ hasText: code }).filter({ hasText: destination })).toHaveCount(1)
    }

    await expect(rows(page).filter({ hasText: /RL\d/ })).toHaveCount(0)
  })
})

test.describe('AS-2.5 density on a 6-inch phone (Round 3 density gate)', () => {
  async function fullRowsOverFifteenMinutes(page: Page, fixture: NearbyFixture): Promise<number[]> {
    const faces = watchFaces(page)
    await openFreshBoardAt(page, fixture, 0)
    await expectTheByLineView(page)
    await expectTheShippedFace(page, faces)
    expect(page.viewportSize()?.height).toBe(839)

    const shown: number[] = []
    for (let step = 0; step <= sweepSteps; step += 1) {
      if (step > 0) {
        await page.clock.fastForward(sweepStepSeconds * 1000)
        await waitForFrames(page)
      }

      await expect(page.locator('.status-banner')).toHaveCount(0)
      shown.push(await fullRowsShown(page))
    }

    return shown
  }

  test(`shows ${String(minimumFullRows)} full rows of the fresh by-line board in the list (its last may lie under the map control, docs/debt.md D73), with the shipped face, at every 15 s over 15 min (${NearbyFixture.BelAir})`, async ({
    page,
  }) => {
    const shown = await fullRowsOverFifteenMinutes(page, NearbyFixture.BelAir)

    expect(
      shown.flatMap((rows, step) =>
        rows < minimumFullRows ? [`+${String(step * sweepStepSeconds)} s: ${String(rows)}`] : [],
      ),
    ).toEqual([])
  })

  test(`shows ${String(minimumFullRows)} full rows on the two-hub board in the list (its last may lie under the map control) at every 15 s over 15 min (001 SC-003; owner decision of 2026-12-06, docs/debt.md D73)`, async ({
    page,
  }) => {
    const shown = await fullRowsOverFifteenMinutes(page, NearbyFixture.CornavinBelAir)

    expect(
      shown.flatMap((rows, step) =>
        rows < minimumFullRows ? [`+${String(step * sweepStepSeconds)} s: ${String(rows)}`] : [],
      ),
    ).toEqual([])
  })

  test(`keeps the times of bus 1 Hôpital Trois-Chêne on one line beside its destination with ${String(minimumFreePixels)} px free at +660 s on the two-hub board (100 %, shipped face)`, async ({
    page,
  }) => {
    const faces = watchFaces(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, 660)
    await expectTheByLineView(page)
    await expectTheShippedFace(page, faces)

    const bus1 = rowTo(page, '1', 'Hôpital Trois-Chêne')
    await expect(bus1).toHaveCount(1)
    expect(await cellKinds(bus1)).toEqual(busyHubKinds)
    await expect(departureCells(bus1).first()).toHaveClass(/departure-token-now/)
    await expect(departureCells(bus1).first()).toHaveClass(/departure-token-too-late/)
    await expect(departureCells(bus1).nth(2)).toHaveClass(/departure-token-clock/)
    await expectOneLineWithRoomToSpare(bus1)
  })

  test(`keeps the times of bus 7 Vessy, Grands-Esserts, "maint. −1F", on one line beside its destination with ${String(minimumFreePixels)} px free at +90 s on the two-hub board (100 %, shipped face)`, async ({
    page,
  }) => {
    const faces = watchFaces(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, 90)
    await expectTheByLineView(page)
    await expectTheShippedFace(page, faces)

    const bus7 = rowTo(page, '7', 'Vessy, Grands-Esserts')
    await expect(bus7).toHaveCount(1)
    expect(await cellKinds(bus7)).toEqual(busyHubKinds)
    await expect(bus7.locator('.platform-sign')).toHaveText(t('departure.platform', { platform: platformOfVessyRow }))
    const leadTime = departureCells(bus7).first()
    await expect(leadTime).toHaveClass(/departure-token-now/)
    await expect(leadTime).toHaveClass(/departure-token-too-late/)
    await expect(leadTime.locator('.departure-token-sub')).toContainText(t('departure.early', { n: 1 }))
    await expect(leadTime.locator('.departure-token-sub')).toContainText(platformOfVessyLeadTime)
    await expectOneLineWithRoomToSpare(bus7)
  })

  test(`lets the 10 Rive 4th-time row take 2 lines at +1065 s, with the walk gate on the line of its 4th time, and keeps ${String(minimumFullRows)} full rows in the list (two-hub board, shipped face)`, async ({
    page,
  }) => {
    const faces = watchFaces(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, 1065)
    await expectTheByLineView(page)
    await expectTheShippedFace(page, faces)

    const rive = rowTo(page, '10', 'Rive')
    await expect(rive).toHaveCount(1)
    expect(await cellKinds(rive)).toEqual([
      TimeCellKind.DepartedMark,
      TimeCellKind.Departure,
      TimeCellKind.Departure,
      TimeCellKind.Departure,
      TimeCellKind.WalkGate,
      TimeCellKind.Departure,
    ])
    const layout = await timesLayoutOf(rive)
    expect(layout).toMatchObject({ besideDestination: true, withinRow: true })
    expect(layout.lines).toBeLessThanOrEqual(2)
    const gate = await rectOf(rive.locator('.walk-gate'))
    const fourthTime = await rectOf(departureCells(rive).nth(3))
    expect(sharesARow(gate, fourthTime)).toBe(true)
    expect(await fullRowsShown(page)).toBeGreaterThanOrEqual(minimumFullRows)
  })

  test(`shows ${String(minimumFullRows)} full rows on Bel-Air at +90 s with the shipped face`, async ({ page }) => {
    const faces = watchFaces(page)
    await openFreshBoardAt(page, NearbyFixture.BelAir, 90)
    await expectTheByLineView(page)
    await expectTheShippedFace(page, faces)

    expect(await fullRowsShown(page)).toBeGreaterThanOrEqual(minimumFullRows)
  })

  test(`shows ${String(minimumFullRows)} full rows when two of the first 10 rows end on a 4th time beyond 30 min (constructed two-hub board)`, async ({
    page,
  }) => {
    const faces = watchFaces(page)
    const board = await boardWithLateFourthTimes(NearbyFixture.CornavinBelAir)
    await page.clock.install({ time: new Date(await fixtureGeneratedAt(NearbyFixture.CornavinBelAir)) })
    await page.route('**/v1/nearby', answerWithBoardOfAge(page, board, 0))
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await expectTheByLineView(page)
    await expectTheShippedFace(page, faces)

    for (let index = rowsKeptAsRecorded; index < rowsKeptAsRecorded + rowsWithALateFourthTime; index += 1) {
      const cells = departureCells(rows(page).nth(index))
      await expect(cells).toHaveCount(4)
      await expect(cells.nth(3)).toHaveClass(/departure-token-clock/)
      await expect(cells.nth(3)).toHaveClass(/departure-token-next/)
    }

    expect(await fullRowsShown(page)).toBeGreaterThanOrEqual(minimumFullRows)
  })
})

test.describe('Row targets (Round 3: the "+n" hit area never leaves its row)', () => {
  test('keeps the "+n" hit area inside its row from 100 to 200 %', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await expect(page.locator('.other-stops-toggle').first()).toBeVisible()

    const outside: string[] = []
    for (const percent of textSizes) {
      await setTextSize(page, percent)
      for (const problem of await otherStopsHitAreasOutsideTheirRow(page)) {
        outside.push(`${String(percent)} %: ${problem}`)
      }
    }

    expect(outside).toEqual([])
  })
})

test.describe('AS-4.6 times spoken in full', () => {
  test('announces the next catchable time of each row, and only that one', async ({ page }) => {
    const nextSpoken = t('departure.next')
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    const tokensPerRow = await rows(page).evaluateAll((items) =>
      items.map((item) =>
        [...item.querySelectorAll(':scope > .way-out-row > .way-out-times > .time-group > .departure-token')].map(
          (token) => ({
            counts: !token.matches('.departure-token-cancelled, .departure-token-too-late'),
            next: token.classList.contains('departure-token-next'),
            spoken: token.querySelector('.visually-hidden')?.textContent ?? '',
          }),
        ),
      ),
    )
    expect(tokensPerRow.some((tokens) => tokens.length > 0)).toBe(true)
    const problems = tokensPerRow.flatMap((tokens, row) => {
      const expectedNext = tokens.findIndex(({ counts }) => counts)

      return tokens.flatMap((token, index) => {
        const isNext = index === expectedNext
        const announced = token.spoken.includes(`, ${nextSpoken}`)

        return token.next === isNext && announced === isNext
          ? []
          : [`row ${String(row + 1)} time ${String(index + 1)}: next ${String(token.next)}, spoken "${token.spoken}"`]
      })
    })
    expect(problems).toEqual([])
    expect(await rows(page).first().ariaSnapshot()).toContain(nextSpoken)
  })

  test('shows "maint." and "suppr." and speaks them as "départ maintenant" and "supprimé"', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    const now = rows(page).locator('.departure-token-now').first()
    await expect(now.locator('.departure-token-time')).toHaveText(t('time.nowShort'))
    const nowSpoken = await now.ariaSnapshot()
    expect(nowSpoken).toContain(t('time.nowLabel'))
    expect(nowSpoken).not.toContain(t('time.nowShort'))

    const cancelled = rows(page).locator('.departure-token-cancelled').first()
    await expect(cancelled.locator('.departure-token-sub')).toContainText(t('departure.cancelledShort'))
    await expect(cancelled.locator('[aria-hidden="true"]', { hasText: t('departure.cancelled') })).toHaveCount(0)
    const cancelledSpoken = await cancelled.ariaSnapshot()
    expect(cancelledSpoken).toContain(t('departure.cancelled'))
    expect(cancelledSpoken).not.toContain(t('departure.cancelledShort'))
  })
})
