import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect, StopBoardFixture, test } from './api-fixtures.ts'
import { departures, openStopBoardThroughTheSearch, rows } from './announcements.ts'
import { swipeRowPastThePoint } from './hide-lines.ts'
import {
  lineHeading,
  lineRows,
  lineStatus,
  meyrin,
  openTheCornavinBelAirBoard,
  openTheCornavinBelAirBoardWithItsCoverage,
  openTheMeyrinLine,
  rowOpener,
  tapOutsideTheRowControls,
  ziplo,
} from './line-screen.ts'

const belAirName = 'Bel-Air'
const cornavinName = 'gare Cornavin'
const cornavinId = 'ch:1:sloid:87057'

async function stopNamesOfTheLineRows(page: Page): Promise<string[]> {
  return page.locator('.line-row-stop').allTextContents()
}

test.describe('003 US4 all the departures of one line (FR-016 to FR-018, AS-4.1 to AS-4.6, rules 36 to 42)', () => {
  test('a tap on a merged row lists every departure of its line at both its stops, with no request of its own', async ({
    page,
  }) => {
    const requests = await openTheCornavinBelAirBoard(page)
    const before = requests.length

    await tapOutsideTheRowControls(rows(page).first())

    await expect(lineHeading(page, meyrin.destination)).toBeFocused()
    await expect(lineRows(page)).toHaveCount(28)
    expect(new Set(await stopNamesOfTheLineRows(page))).toEqual(new Set([belAirName, cornavinName]))
    expect(requests).toHaveLength(before)
  })

  test("says « aucun autre départ dans l'heure » only when the answer of every stop of the screen covers the hour", async ({
    page,
  }) => {
    await openTheCornavinBelAirBoardWithItsCoverage(page, [])
    await tapOutsideTheRowControls(rows(page).first())
    await expect(lineHeading(page, meyrin.destination)).toBeVisible()
    await expect(page.getByText(t('line.end'))).toBeVisible()
  })

  test('says nothing of the end of the hour when the answer of one of its stops stops short', async ({ page }) => {
    await openTheCornavinBelAirBoardWithItsCoverage(page, [cornavinId])
    await tapOutsideTheRowControls(rows(page).first())
    await expect(lineHeading(page, meyrin.destination)).toBeVisible()
    await expect(page.getByText(t('line.end'))).toHaveCount(0)
  })

  test('follows the board: « en direct », then « données anciennes » past 2 minutes (AS-4.3)', async ({ page }) => {
    await openTheMeyrinLine(page)
    await expect(lineStatus(page)).toHaveText(t('line.sub', { ...meyrin, status: t('board.live') }))

    await page.clock.fastForward('03:00')

    await expect(lineStatus(page)).toContainText(t('board.staleShort'))
  })

  test('opens from a row of a stop board at that stop only, with no request of its own (AS-4.1, AS-4.4)', async ({
    page,
  }) => {
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/departures')) {
        asked.push(request.url())
      }
    })
    await page.context().clearPermissions()
    await openStopBoardThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp')
    const before = asked.length

    await tapOutsideTheRowControls(rows(page).first())

    await expect(page.locator('.line-screen h1')).toBeFocused()
    expect(new Set(await stopNamesOfTheLineRows(page))).toEqual(new Set(['Plainpalais']))
    expect(asked).toHaveLength(before)
  })

  test('« +n » takes a tap under the destination line, and the destination line opens the screen', async ({ page }) => {
    await openTheCornavinBelAirBoard(page)
    const first = rows(page).first()
    const chip = await first.locator('.other-stops-chip').boundingBox()
    if (chip === null) {
      throw new Error('The « +n » chip has no box')
    }

    await page.touchscreen.tap(chip.x + chip.width / 2, chip.y + chip.height + 6)
    await expect(first.locator('button.other-stops-toggle')).toHaveAttribute('aria-expanded', 'true')

    const destination = await first.locator('.way-out-destination').boundingBox()
    if (destination === null) {
      throw new Error('The destination has no box')
    }

    await page.touchscreen.tap(chip.x + chip.width / 2, destination.y + destination.height / 2)
    await expect(lineHeading(page, meyrin.destination)).toBeVisible()
  })

  test('each departure leads with its stop and platform, and says its time and its cue to a screen reader', async ({
    page,
  }) => {
    await openTheMeyrinLine(page)
    const first = lineRows(page).first()

    await expect(first.locator('.line-row-stop')).toHaveText(/Bel-Air|gare Cornavin/)
    await expect(first.locator('.platform-sign')).toBeVisible()
    for (const row of await lineRows(page).all()) {
      await expect(row.locator('.line-row-times .visually-hidden').first()).toHaveText(/départ|parti/)
    }
  })

  test('back returns to the board, the focus on the destination of the tapped row', async ({ page }) => {
    await openTheMeyrinLine(page)

    await page.goBack()

    await expect(rowOpener(page, meyrin)).toBeFocused()
  })

  test('back keeps the place in the list and the unfolded « +n » rows', async ({ page }) => {
    await openTheCornavinBelAirBoard(page)
    const first = rows(page).first()
    await first.locator('button.other-stops-toggle').tap()
    await expect(first.locator('.other-stop')).toBeVisible()
    const scroller = page.getByTestId('board-scroller')
    const scrolled = await scroller.evaluate((element) => {
      element.scrollTop = 150

      return element.scrollTop
    })
    expect(scrolled).toBe(150)
    const lower = rows(page).nth(7)

    await tapOutsideTheRowControls(lower)
    await expect(page.locator('.line-screen')).toBeVisible()
    await page.goBack()

    await expect(rows(page).first().locator('.other-stop')).toBeVisible()
    expect(Math.abs((await scroller.evaluate((element) => element.scrollTop)) - scrolled)).toBeLessThanOrEqual(1)
  })

  test('an unfolded « aussi à » row opens the line of its parent row, and back returns to the parent row', async ({
    page,
  }) => {
    await openTheCornavinBelAirBoard(page)
    const first = rows(page).first()
    await first.locator('button.other-stops-toggle').tap()

    await first.locator('.other-stop').tap()
    await expect(lineHeading(page, meyrin.destination)).toBeFocused()
    await page.goBack()

    await expect(rowOpener(page, meyrin)).toBeFocused()
  })

  test('« par arrêt »: a row opens its line at that stop only, and back returns to that row of its group', async ({
    page,
  }) => {
    await openTheCornavinBelAirBoard(page)
    await page.getByRole('button', { name: t('board.view.byStop'), exact: true }).tap()
    const ziploRow = page.locator('.stop-group').nth(1).locator('.way-out').first()

    await tapOutsideTheRowControls(ziploRow)

    await expect(lineHeading(page, ziplo.destination)).toBeFocused()
    expect(new Set(await stopNamesOfTheLineRows(page))).toEqual(new Set([cornavinName]))
    await page.goBack()
    await expect(
      page
        .locator('.stop-group')
        .nth(1)
        .getByRole('button', { name: t('line.open', ziplo) }),
    ).toBeFocused()
  })

  test('the badge, « +n » and the « Masquer la ligne » strip keep their behaviour and never open the screen', async ({
    page,
  }) => {
    await openTheCornavinBelAirBoard(page)
    const first = rows(page).first()

    await first.locator('.line-badge-button').tap()
    await expect(first.locator('.line-actions')).toBeVisible()
    await first.locator('.line-actions-hint').tap()
    await first.locator('button.other-stops-toggle').tap()
    await expect(first.locator('.other-stop')).toBeVisible()

    await expect(page.locator('.line-screen')).toHaveCount(0)
    await expect(departures(page)).toBeVisible()
  })

  test('a swipe that hides a line never opens the screen', async ({ page }) => {
    await openTheCornavinBelAirBoard(page)

    await swipeRowPastThePoint(page, rows(page).first())

    await expect(rowOpener(page, meyrin)).toHaveCount(0)
    await expect(departures(page)).toBeVisible()
    await expect(page.locator('.line-screen')).toHaveCount(0)
  })

  test('a tap on the destination line reaches the destination, not « +n » below it', async ({ page }) => {
    await openTheCornavinBelAirBoard(page)
    const destination = rows(page).first().locator('.way-out-destination')
    const box = await destination.boundingBox()
    if (box === null) {
      throw new Error('The destination has no box')
    }

    const reached = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.className ?? '',
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    )

    expect(reached).toBe('way-out-open')
  })
})
