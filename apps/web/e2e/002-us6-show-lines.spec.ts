import type { HiddenLine } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import {
  cardAction,
  cardTitle,
  departures,
  heardSince,
  heardTexts,
  lastHeard,
  recordHeard,
  rows,
  searchField,
  searchResults,
  stopGroups,
} from './announcements.ts'
import { messageStrip } from './favourites.ts'
import { backFromSettings, failureBanner, menuControl, menuEntry, openSettings, stopHeader } from './header.ts'
import {
  absentBus1,
  annemasseLastShownLine,
  annemasseLinesBut,
  boardNotice,
  byLineRowsOfLine,
  hiddenLineItemText,
  hiddenLineItems,
  hiddenLinesHeading,
  hiddenLinesList,
  lineActionsControl,
  hideLineControl,
  openBelAirWithTram14Hidden,
  openByStopWithTheStationLinesHidden,
  openWithHiddenLines,
  rowOffsetOf,
  rowsOfLine,
  showLineControl,
  stationLinesOfCornavinBoth,
  storeWithHiddenLines,
  swipeRowPastThePoint,
  tram14,
} from './hide-lines.ts'
import { searchFromTheNearbyHeader } from './start-scenarios.ts'
import {
  expectTheNearbyBoard,
  goHomeThroughTheHouse,
  morningFavourites,
  relaunchOffline,
  serveTheMorning,
  storeOf,
} from './start.ts'
import {
  controlStorageWrites,
  readStoredClientStore,
  seedClientStore,
  setStorageWritesRefused,
  storedText,
} from './store.ts'

const offlineAfterMilliseconds = 121_000

function refusal(what: string): string {
  return t('refused.message', { what })
}

async function storedHiddenLines(page: Page): Promise<HiddenLine[]> {
  return (await readStoredClientStore(page)).hiddenLines
}

async function showTram14InThreeTaps(page: Page): Promise<void> {
  await menuControl(page).tap()
  await menuEntry(page, t('settings.title')).tap()
  await showLineControl(page, tram14).tap()

  await expect(hiddenLinesList(page)).toHaveCount(0)
  await expect(page.getByText(t('settings.lines.empty'), { exact: true })).toBeVisible()
  expect(await storedHiddenLines(page)).toEqual([])
}

async function waitForTheAppWrites(page: Page): Promise<void> {
  await expect.poll(async () => (await readStoredClientStore(page)).lastBoard).toBeDefined()
}

test.describe('002 US6 show hidden lines again from Paramètres (AS-6.4, FR-023)', () => {
  test('AS-6.4 Paramètres lists every hidden line by mode and code, sorted, one absent today included; « Afficher » shows it again, focuses the section heading, is heard, and the nearby board follows', async ({
    page,
  }) => {
    await recordHeard(page)
    await openWithHiddenLines(page, NearbyFixture.BelAir, [tram14, absentBus1])
    await expect(rows(page).first()).toBeVisible()
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: '14' }))

    await openSettings(page)
    await expect(hiddenLinesHeading(page)).toBeVisible()
    await expect(hiddenLineItems(page).locator('.hidden-line-label')).toHaveText([
      hiddenLineItemText(absentBus1),
      hiddenLineItemText(tram14),
    ])
    await expect(showLineControl(page, absentBus1)).toBeVisible()

    await showLineControl(page, tram14).tap()

    await expect(hiddenLineItems(page)).toHaveCount(1)
    await expect(hiddenLinesHeading(page)).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('announce.lineShown', { line: '14' })))
    expect(await storedHiddenLines(page)).toEqual([absentBus1])

    await backFromSettings(page)
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
    await expect(boardNotice(page)).toHaveText('')

    await openSettings(page)
    await showLineControl(page, absentBus1).tap()
    await expect(hiddenLinesList(page)).toHaveCount(0)
    await expect(page.getByText(t('settings.lines.empty'), { exact: true })).toBeVisible()
    expect(await storedHiddenLines(page)).toEqual([])
  })

  test('AS-6.5 a stop board shows every line, its badges are plain and its rows do not swipe; Paramètres opened on it shows the line again, the stop board unchanged and the nearby board following', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: false })
    await openActivated(page)
    await expect(byLineRowsOfLine(page, '14').first()).toBeVisible()
    const nearbyRowsOf14 = await byLineRowsOfLine(page, '14').count()
    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '14').first())
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)

    await searchFromTheNearbyHeader(page, 'cornavin')
    await searchResults(page).first().tap()
    await expect(stopHeader(page)).toBeVisible()
    await expect(rowsOfLine(page, '14').first()).toBeVisible()
    const stopRowsOf14 = await rowsOfLine(page, '14').count()
    await expect(page.locator('.line-badge-button')).toHaveCount(0)
    await expect(page.locator('li.way-out-swipeable')).toHaveCount(0)
    await expect(boardNotice(page)).toHaveCount(0)
    await swipeRowPastThePoint(page, rowsOfLine(page, '14').first())
    await expect(rowsOfLine(page, '14')).toHaveCount(stopRowsOf14)
    expect(await rowOffsetOf(rowsOfLine(page, '14').first())).toBe(0)

    await openSettings(page)
    await expect(hiddenLineItems(page).locator('.hidden-line-label')).toHaveText([hiddenLineItemText(tram14)])
    await showLineControl(page, tram14).tap()
    await expect(hiddenLinesList(page)).toHaveCount(0)
    await backFromSettings(page)

    await expect(stopHeader(page)).toBeVisible()
    await expect(rowsOfLine(page, '14')).toHaveCount(stopRowsOf14)
    await page.goBack()
    await expect(searchField(page)).toBeVisible()
    await page.goBack()
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(nearbyRowsOf14)
    await expect(boardNotice(page)).toHaveText('')
  })
})

test.describe('002 US6 every line hidden, the "by stop" copy and the kept board (FR-023, edge cases)', () => {
  test('a swipe that hides the last shown line leaves the sand card, focused and heard after the hiding; « Afficher ces lignes » shows them again, focuses the list and says how many', async ({
    page,
  }) => {
    await recordHeard(page)
    const others = await annemasseLinesBut(annemasseLastShownLine)
    await openWithHiddenLines(page, NearbyFixture.AnnemasseDeffaugt, others)
    await expect(byLineRowsOfLine(page, annemasseLastShownLine).first()).toBeVisible()
    await expect(rows(page)).toHaveCount(await byLineRowsOfLine(page, annemasseLastShownLine).count())
    const heardBefore = (await heardTexts(page)).length

    await swipeRowPastThePoint(page, byLineRowsOfLine(page, annemasseLastShownLine).first())

    const title = t('state.allLinesHidden.title')
    await expect(cardTitle(page)).toHaveText(title)
    await expect(cardTitle(page)).toBeFocused()
    await expect(page.locator('.state-text')).toHaveText(
      t('state.allLinesHidden.text.many', { n: numberText(others.length + 1) }),
    )
    await expect
      .poll(() => heardSince(page, heardBefore))
      .toContain(announce(t('announce.lineHidden', { line: annemasseLastShownLine })))
    expect((await storedHiddenLines(page)).map(({ lineCode }) => lineCode)).toContain(annemasseLastShownLine)

    await cardAction(page, t('state.action.showLines')).tap()

    await expect(byLineRowsOfLine(page, annemasseLastShownLine).first()).toBeVisible()
    await expect(rows(page)).not.toHaveCount(await byLineRowsOfLine(page, annemasseLastShownLine).count())
    await expect(departures(page)).toBeFocused()
    await expect
      .poll(() => lastHeard(page))
      .toBe(announce(t('announce.linesShown', { n: numberText(others.length + 1) })))
    expect(await storedHiddenLines(page)).toEqual([])
  })

  test('a "by stop" group whose in-hour departures are all of hidden lines says so, never « aucun départ dans l\'heure », and the notice counts the lines', async ({
    page,
  }) => {
    const stationLines = await stationLinesOfCornavinBoth()
    await openByStopWithTheStationLinesHidden(page)

    await expect(stopGroups(page).locator('.stop-empty')).toHaveCount(1)
    await expect(page.getByText(t('board.stopEmpty'), { exact: true })).toHaveCount(0)
    await expect(stopGroups(page).locator('li.way-out').first()).toBeVisible()
    await expect(boardNotice(page)).toHaveText(t('board.linesHiddenCount', { n: numberText(stationLines.length) }))
  })

  test('the kept nearby board, opened offline, leaves out the hidden line and still names it', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '14').first())
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    await waitForTheAppWrites(page)

    const offline = await relaunchOffline(page, offlineAfterMilliseconds)

    await expect(failureBanner(offline)).toBeVisible()
    await expect(rows(offline).first()).toBeVisible()
    await expect(byLineRowsOfLine(offline, '12').first()).toBeVisible()
    await expect(byLineRowsOfLine(offline, '14')).toHaveCount(0)
    await expect(boardNotice(offline)).toHaveText(t('board.lineHidden', { line: '14' }))
  })
})

test.describe('002 US6 refused writes (FR-007)', () => {
  test('a hiding the phone refuses, by swipe or by « Masquer la ligne », leaves the line shown in place, with the refusal shown and heard', async ({
    page,
  }) => {
    await recordHeard(page)
    await controlStorageWrites(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
    await waitForTheAppWrites(page)
    await setStorageWritesRefused(page, true)
    const kept = await storedText(page)
    const refused = refusal(t('refused.lineHide', { line: '14' }))

    await swipeRowPastThePoint(page, byLineRowsOfLine(page, '14').first())

    await expect(messageStrip(page)).toHaveText(refused)
    await expect.poll(() => lastHeard(page)).toBe(announce(refused))
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
    await expect.poll(() => rowOffsetOf(byLineRowsOfLine(page, '14').first())).toBe(0)
    await expect(boardNotice(page)).toHaveText('')

    await lineActionsControl(page, tram14).first().tap()
    await expect(messageStrip(page)).toHaveCount(0)
    await hideLineControl(page, tram14).tap()

    await expect(messageStrip(page)).toHaveText(refused)
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
    expect(await storedText(page)).toBe(kept)
  })

  test('« Afficher » refused in Paramètres keeps the line listed and hidden, with the refusal shown and heard', async ({
    page,
  }) => {
    await recordHeard(page)
    await controlStorageWrites(page)
    await openBelAirWithTram14Hidden(page)
    await waitForTheAppWrites(page)
    await openSettings(page)
    await setStorageWritesRefused(page, true)
    const kept = await storedText(page)
    const refused = refusal(t('refused.lineShow', { line: '14' }))

    await showLineControl(page, tram14).tap()

    await expect(messageStrip(page)).toHaveText(refused)
    await expect.poll(() => lastHeard(page)).toBe(announce(refused))
    await expect(hiddenLineItems(page)).toHaveCount(1)
    expect(await storedText(page)).toBe(kept)
    await backFromSettings(page)
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
  })
})

test.describe('002 US6 SC-008: a hidden line shown again in at most 3 taps (menu, Paramètres, the line)', () => {
  test('from the nearby board', async ({ page }) => {
    await openBelAirWithTram14Hidden(page)

    await showTram14InThreeTaps(page)
  })

  test("from Page d'accueil", async ({ page }) => {
    await seedClientStore(page, { ...storeOf(morningFavourites), hiddenLines: [tram14] })
    await serveTheMorning(page)
    await page.goto('/')
    await expectTheNearbyBoard(page)
    await goHomeThroughTheHouse(page)

    await showTram14InThreeTaps(page)
  })

  test.describe('without a position', () => {
    test.use({ permissions: [] })

    test('from a stop board', async ({ page }) => {
      await seedClientStore(page, storeWithHiddenLines([tram14]))
      await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: true })
      await page.goto('/')
      await cardAction(page, t('search.placeholder')).tap()
      await searchField(page).fill('cornavin')
      await searchResults(page).first().tap()
      await expect(stopHeader(page)).toBeVisible()
      await expect(rowsOfLine(page, '14').first()).toBeVisible()

      await showTram14InThreeTaps(page)
    })
  })
})
