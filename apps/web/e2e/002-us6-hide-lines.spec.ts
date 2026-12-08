import { BoardView, type HiddenLine, TransportMode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { conjunctionText } from '../src/i18n/list.ts'
import { t } from '../src/i18n/t.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { departures, lastHeard, recordHeard, rows, stopGroups } from './announcements.ts'
import { holdRow, pullDown, signedPixels, SwipeDirection, SwipeStart, swipeRow } from './gestures.ts'
import {
  beforeThePoint,
  boardNotice,
  byLineRowsOfLine,
  byStopRowsOfLine,
  hideLineControl,
  holdRowPastThePoint,
  lineActionsControl,
  pastThePoint,
  rowOffsetOf,
  swipeRowPastThePoint,
  swipeUnderlay,
  tram14,
} from './hide-lines.ts'
import { bodyProblemsOf, expectNearbyRequestsToStayAt, recordRequests } from './requests.ts'
import { viewButton } from './start-scenarios.ts'
import { readStoredClientStore, relaunch } from './store.ts'
import { targetsSmallerThanMinimum } from './targets.ts'

const tram12: HiddenLine = { lineIds: ['ojp:91012:B'], lineCode: '12', mode: TransportMode.Tram }
const followingPixels = 100
const followingTolerancePixels = 2
const scrolledPixels = 150

function heardHidden(line: HiddenLine): string {
  return announce(t('announce.lineHidden', { line: line.lineCode }))
}

async function openBelAir(page: Page): Promise<void> {
  await openActivated(page)
  await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
}

async function focusedElement(page: Page): Promise<string> {
  return page.evaluate(() => {
    const focused = document.activeElement

    return focused === null ? 'none' : `${focused.tagName} ${focused.getAttribute('aria-label') ?? ''}`
  })
}

async function storedHiddenLines(page: Page): Promise<HiddenLine[]> {
  return (await readStoredClientStore(page)).hiddenLines
}

async function lineCodeOf(row: Locator): Promise<string> {
  return (await row.locator('.line-code').textContent()) ?? ''
}

async function expectNothingHidden(page: Page, rowCount: number): Promise<void> {
  await expect(rows(page)).toHaveCount(rowCount)
  await expect(boardNotice(page)).toHaveText('')
  expect(await storedHiddenLines(page)).toEqual([])
}

test.describe('002 US6 hide a line by swiping its row (AS-6.1, FR-022, FR-023)', () => {
  test('AS-6.1 "par ligne", to the left: the row follows the finger over the eye-off layer, then tram 14 leaves in both directions, heard, named by the notice, the focus staying, still hidden after a relaunch', async ({
    page,
  }) => {
    await recordHeard(page)
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const swiped = byLineRowsOfLine(page, '14').first()
    const focusBefore = await focusedElement(page)

    const held = await holdRow(page, swiped, -followingPixels)
    await held.moveBy(-followingPixels)
    await expect.poll(() => rowOffsetOf(swiped)).toBeCloseTo(-followingPixels, followingTolerancePixels)
    await expect(swipeUnderlay(swiped)).toHaveClass(/swipe-underlay-from-right/)
    await expect(swipeUnderlay(swiped)).not.toHaveClass(/swipe-underlay-past/)
    await expect(swipeUnderlay(swiped)).toHaveText(t('board.swipe.drag'))
    await expect(swipeUnderlay(swiped).locator('svg')).toBeVisible()

    await held.moveBy(-(await pastThePoint(swiped)))
    await expect(swipeUnderlay(swiped)).toHaveClass(/swipe-underlay-past/)
    await expect(swipeUnderlay(swiped)).toHaveText(t('board.swipe.release', { line: '14' }))
    await expect(swipeUnderlay(swiped).locator('svg')).toBeVisible()
    await held.lift()

    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    await expect(rows(page).first()).toBeVisible()
    await expect.poll(() => lastHeard(page)).toBe(heardHidden(tram14))
    await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: '14' }))
    expect(await focusedElement(page)).toBe(focusBefore)
    expect(await storedHiddenLines(page)).toEqual([tram14])
    await expectNearbyRequestsToStayAt(page, requests, 1)

    const reopened = await relaunch(page, async (fresh) => {
      await serveNearbyBoard(fresh, NearbyFixture.BelAir)
    })
    await expect(rows(reopened).first()).toBeVisible()
    await expect(byLineRowsOfLine(reopened, '14')).toHaveCount(0)
    await expect(boardNotice(reopened)).toHaveText(t('board.lineHidden', { line: '14' }))
  })

  test('AS-6.1 "par arrêt", to the right: the row follows the finger, then tram 14 leaves the group in both directions, heard and named by the notice', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await viewButton(page, t('board.view.byStop')).tap()
    await expect(byStopRowsOfLine(page, '14')).toHaveCount(2)
    const swiped = byStopRowsOfLine(page, '14').last()

    const held = await holdRowPastThePoint(page, swiped, SwipeDirection.Right)
    await expect
      .poll(() => rowOffsetOf(swiped))
      .toBeGreaterThan((await pastThePoint(swiped)) - followingTolerancePixels)
    await expect(swipeUnderlay(swiped)).toHaveClass(/swipe-underlay-from-left/)
    await expect(swipeUnderlay(swiped)).toHaveText(t('board.swipe.release', { line: '14' }))
    await held.lift()

    await expect(byStopRowsOfLine(page, '14')).toHaveCount(0)
    await expect(stopGroups(page).locator('li.way-out').first()).toBeVisible()
    await expect.poll(() => lastHeard(page)).toBe(heardHidden(tram14))
    await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: '14' }))
    const stored = await readStoredClientStore(page)
    expect(stored.hiddenLines).toEqual([tram14])
    expect(stored.boardView).toBe(BoardView.ByStop)
  })

  test('FR-023 the notice names two hidden lines, then gives the count from three', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)

    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '14').first())
    await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: '14' }))
    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '12').first(), SwipeDirection.Right)
    await expect(boardNotice(page)).toHaveText(t('board.linesHidden', { lines: conjunctionText(['14', '12']) }))
    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '18').first())
    await expect(boardNotice(page)).toHaveText(t('board.linesHiddenCount', { n: '3' }))
    expect((await storedHiddenLines(page)).map(({ lineCode }) => lineCode)).toEqual(['14', '12', '18'])
  })
})

test.describe('002 US6 a move that hides nothing (AS-6.2, the edge start, FR-022)', () => {
  test('AS-6.2 a swipe released before the point: the row follows, then returns to its place and nothing is hidden', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const rowCount = await rows(page).count()
    const swiped = byLineRowsOfLine(page, '14').first()
    const short = await beforeThePoint(swiped)

    const held = await holdRow(page, swiped, -short)
    await held.moveBy(-short)
    await expect.poll(() => rowOffsetOf(swiped)).toBeCloseTo(-short, followingTolerancePixels)
    await expect(swipeUnderlay(swiped)).toHaveText(t('board.swipe.drag'))
    await held.lift()

    await expect.poll(() => rowOffsetOf(swiped)).toBe(0)
    await expect(swipeUnderlay(swiped)).toHaveCount(0)
    await expectNothingHidden(page, rowCount)
    await expectNearbyRequestsToStayAt(page, requests, 1)
  })

  test('AS-6.2 a vertical move that starts on a row scrolls the board and hides nothing', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const rowCount = await rows(page).count()
    const scroller = page.getByTestId('board-scroller')
    const swiped = rows(page).nth(2)

    const held = await holdRow(page, swiped, 0)
    await held.moveBy(0, -400)
    expect(await rowOffsetOf(swiped)).toBe(0)
    await expect(swipeUnderlay(swiped)).toHaveCount(0)
    await held.lift()

    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(scrolledPixels)
    await expectNothingHidden(page, rowCount)
  })

  test('AS-6.2 a pull down that starts on a row refreshes the board and hides nothing', async ({ page }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const rowCount = await rows(page).count()

    await pullDown(page, departures(page))

    await expect.poll(() => requests.length).toBe(2)
    await expectNothingHidden(page, rowCount)
  })

  test('AS-6.2 a mostly vertical diagonal pulls to refresh and hides nothing', async ({ page }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const rowCount = await rows(page).count()

    await swipeRow(page, rows(page).first(), 120, { dy: 260 })

    await expect.poll(() => requests.length).toBe(2)
    await expectNothingHidden(page, rowCount)
  })

  test('a mostly horizontal diagonal past the point hides the line and the pull to refresh gives up', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const swiped = rows(page).first()
    const lineCode = await lineCodeOf(swiped)

    await swipeRow(page, swiped, -(await pastThePoint(swiped)), { dy: 130 })

    await expect(byLineRowsOfLine(page, lineCode)).toHaveCount(0)
    await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: lineCode }))
    await expectNearbyRequestsToStayAt(page, requests, 1)
  })

  for (const start of [SwipeStart.LeftEdgeBand, SwipeStart.RightEdgeBand]) {
    const direction = start === SwipeStart.LeftEdgeBand ? SwipeDirection.Right : SwipeDirection.Left

    test(`a swipe that starts within 48 px of the ${start === SwipeStart.LeftEdgeBand ? 'left' : 'right'} screen edge never moves the row nor hides it (the phone's back gesture)`, async ({
      page,
    }) => {
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openBelAir(page)
      const rowCount = await rows(page).count()
      const swiped = byLineRowsOfLine(page, '14').first()
      const dx = signedPixels(direction, await pastThePoint(swiped))

      const held = await holdRow(page, swiped, dx, start)
      await held.moveBy(dx)
      expect(await rowOffsetOf(swiped)).toBe(0)
      await expect(swipeUnderlay(swiped)).toHaveCount(0)
      await held.lift()

      await expectNothingHidden(page, rowCount)
    })
  }
})

test.describe('002 US6 hide a line without a swipe (AS-6.3, FR-022, design decision 6)', () => {
  test('AS-6.3 by tap: the badge button, named by mode and code, unfolds « Masquer la ligne 14 », which hides both directions, moves the focus to the list and is heard', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    await expect(lineActionsControl(page, tram14)).toHaveCount(2)
    const badge = lineActionsControl(page, tram14).first()
    await expect(badge).toHaveAttribute('aria-expanded', 'false')
    await expect(hideLineControl(page, tram14)).toHaveCount(0)

    await badge.tap()

    await expect(badge).toHaveAttribute('aria-expanded', 'true')
    await expect(badge).toBeFocused()
    const strip = byLineRowsOfLine(page, '14').first().locator('.line-actions')
    await expect(hideLineControl(strip, tram14)).toBeVisible()
    await expect(strip).toContainText(t('board.line.hideHint'))

    await hideLineControl(page, tram14).tap()

    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    await expect(departures(page)).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(heardHidden(tram14))
    await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: '14' }))
    expect(await storedHiddenLines(page)).toEqual([tram14])
  })

  test("AS-6.3 by keyboard: Enter on the badge unfolds the strip, Tab past the row's destination (003 rule 36) reaches « Masquer la ligne 14 », Enter hides the line", async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)
    const badge = lineActionsControl(page, tram14).first()
    await badge.focus()

    await page.keyboard.press('Enter')
    await expect(badge).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Tab')
    await expect(page.locator(focusMarkSelector(FocusMark.Row)).first()).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(hideLineControl(page, tram14)).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    await expect(departures(page)).toBeFocused()
    expect(await storedHiddenLines(page)).toEqual([tram14])
  })

  test('AS-6.3 the badge folds the strip again, and the badge and « Masquer la ligne » take at least 48 × 48 px, on rows with « +n » too (design rule 3)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(page.locator('.other-stops-toggle').first()).toBeVisible()
    const badge = lineActionsControl(page, tram14).first()
    await badge.tap()
    await expect(hideLineControl(page, tram14)).toBeVisible()

    expect(await targetsSmallerThanMinimum(page)).toEqual([])

    await badge.tap()
    await expect(badge).toHaveAttribute('aria-expanded', 'false')
    await expect(hideLineControl(page, tram14)).toHaveCount(0)
    expect(await storedHiddenLines(page)).toEqual([])
  })
})

test.describe('002 US6 hiding asks nothing of the server (FR-023, constitution III)', () => {
  test('no request follows a hiding, and no request carries a line id, its body holding only the fields of its schema, the next refresh included', async ({
    page,
  }) => {
    const recorded = recordRequests(page)
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openBelAir(page)

    await lineActionsControl(page, tram12).first().tap()
    await hideLineControl(page, tram12).tap()
    await expect(byLineRowsOfLine(page, '12')).toHaveCount(0)
    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '14').first())
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    await expectNearbyRequestsToStayAt(page, requests, 1)

    await page.clock.fastForward('01:01')
    await expect.poll(() => requests.length).toBe(2)

    const sent = recorded.map(({ url, body }) => `${url} ${body === undefined ? '' : JSON.stringify(body)}`)
    const hiddenIds = [...tram14.lineIds, ...tram12.lineIds]
    expect(sent.filter((request) => hiddenIds.some((lineId) => request.includes(lineId)))).toEqual([])
    expect(bodyProblemsOf(recorded)).toEqual([])
    expect(requests[1]?.hiddenModes).toEqual(requests[0]?.hiddenModes)
    expect(await storedHiddenLines(page)).toEqual([tram12, tram14])
  })
})
