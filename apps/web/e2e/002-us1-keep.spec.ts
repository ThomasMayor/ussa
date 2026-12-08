import type { FavouriteStop } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import { expect, failStopBoardRequestsWithStatus, serveStops, StopBoardFixture, test } from './api-fixtures.ts'
import {
  heard,
  heardSince,
  heardTexts,
  openStopBoardThroughTheSearch,
  recordHeard,
  rows,
  searchField,
  searchResultList,
  searchResults,
} from './announcements.ts'
import { cutTextProblems } from './cut-text.ts'
import {
  favouriteToggle,
  messageStrip,
  openSearchResults,
  openSearchResultsWithEveryWriteRefused,
  openSearchResultsWithOneStarPressed,
  openSearchWithARefusedStar,
  plainpalaisFavourite,
  refusedMark,
  searchFromTheCard,
} from './favourites.ts'
import { stopHeader } from './header.ts'
import { holdTheTime } from './large-text-screens.ts'
import { apiRequestsOf, recordRequests } from './requests.ts'
import {
  favouriteNames,
  favouriteOpen,
  goHomeThroughTheHouse,
  openWithFavourites,
  relaunchOffline,
  removedMark,
  removeControl,
  serveTheMorning,
  startEditing,
  startHeading,
  stopTitle,
  undoControl,
  undoRow,
} from './start.ts'
import { relaunch, storedFavouriteStops, storedText } from './store.ts'
import { targetsSmallerThanMinimum } from './targets.ts'
import { applyTextSize } from './text-size.ts'

const stop = 'Plainpalais'
const query = 'plainp'
const added = announce(t('announce.favouriteAdded', { stop }))
const removed = announce(t('announce.favouriteRemoved', { stop }))
const focusOnTheStar = `button:${t('favourites.toggle', { stop })}`
const defaultTextSize = 100
const largestTextSize = 200

function refusal(what: string): string {
  return t('refused.message', { what })
}

function headerStar(page: Page): Locator {
  return favouriteToggle(stopHeader(page), stop)
}

function resultStar(page: Page): Locator {
  return favouriteToggle(searchResultList(page), stop)
}

function statusRegion(page: Page): Locator {
  return page.getByRole('status')
}

async function storedFavourites(page: Page): Promise<FavouriteStop[]> {
  return storedFavouriteStops(page)
}

async function tapAndHear(page: Page, star: Locator, text: string): Promise<void> {
  const before = (await heardTexts(page)).length
  await star.tap()

  await expect.poll(() => heardSince(page, before)).toEqual([text])
  expect((await heard(page)).at(-1)?.focus).toBe(focusOnTheStar)
}

async function expectTheResultCountHeard(page: Page): Promise<void> {
  await expect(statusRegion(page)).toHaveText(announce(t('search.oneResult')))
}

async function openTheBoardOfTheFirstResult(page: Page): Promise<void> {
  await searchResults(page).first().tap()
  await expect(rows(page).first()).toBeVisible()
  await expect(statusRegion(page)).toHaveText(announce(t('announce.departuresShown')))
}

async function openThePlainpalaisResults(page: Page): Promise<void> {
  await openSearchResults(page, [StopBoardFixture.Plainpalais, StopBoardFixture.VernierVillage], query)
  await expectTheResultCountHeard(page)
}

async function openThePlainpalaisResultsWithEveryWriteRefused(
  page: Page,
  favourites: readonly FavouriteStop[],
): Promise<string> {
  const seeded = await openSearchResultsWithEveryWriteRefused(page, [StopBoardFixture.Plainpalais], query, favourites)
  await expectTheResultCountHeard(page)

  return seeded
}

async function expectFullTargetsAndNoCutText(page: Page): Promise<void> {
  await holdTheTime(page)
  const found = []
  for (const percent of [defaultTextSize, largestTextSize]) {
    await applyTextSize(page, percent)
    found.push({
      percent,
      smallTargets: await targetsSmallerThanMinimum(page),
      cutText: percent === largestTextSize ? await cutTextProblems(page) : [],
    })
  }

  expect(found).toEqual([
    { percent: defaultTextSize, smallTargets: [], cutText: [] },
    { percent: largestTextSize, smallTargets: [], cutText: [] },
  ])
}

test.describe('002 US1 keep a stop as a favourite (FR-001, FR-002, FR-003a, SC-002)', () => {
  test.beforeEach(async ({ context }) => {
    await context.clearPermissions()
  })

  test('AS-1.1 and AS-1.2: one tap on the stop header star marks the stop, heard with the focus kept; one more tap unmarks it', async ({
    page,
  }) => {
    await recordHeard(page)
    await openStopBoardThroughTheSearch(page, StopBoardFixture.Plainpalais, query)
    await expect(statusRegion(page)).toHaveText(announce(t('announce.departuresShown')))
    await expect(headerStar(page)).toHaveAttribute('aria-pressed', 'false')

    await tapAndHear(page, headerStar(page), added)
    await expect(headerStar(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(headerStar(page)).toBeFocused()
    expect(await storedFavourites(page)).toEqual([plainpalaisFavourite])

    await tapAndHear(page, headerStar(page), removed)
    await expect(headerStar(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(headerStar(page)).toBeFocused()
    expect(await storedFavourites(page)).toEqual([])
    await expect(rows(page).first()).toBeVisible()
  })

  test('AS-1.3: one tap on a result star keeps the stop without opening its board, the focus and the query staying; one more tap unmarks it', async ({
    page,
  }) => {
    await recordHeard(page)
    const recorded = recordRequests(page)
    await openThePlainpalaisResults(page)
    const address = page.url()
    const historyLength = await page.evaluate(() => history.length)
    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'false')

    await tapAndHear(page, resultStar(page), added)
    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(resultStar(page)).toBeFocused()
    expect(await storedFavourites(page)).toEqual([plainpalaisFavourite])

    await tapAndHear(page, resultStar(page), removed)
    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(resultStar(page)).toBeFocused()
    expect(await storedFavourites(page)).toEqual([])

    await expect(searchField(page)).toHaveValue(query)
    await expect(stopHeader(page)).toHaveCount(0)
    expect(page.url()).toBe(address)
    expect(await page.evaluate(() => history.length)).toBe(historyLength)
    const stopBoardRequests = apiRequestsOf(recorded).filter(({ url }) => new URL(url).pathname.endsWith('/departures'))
    expect(stopBoardRequests).toEqual([])
  })

  test('FR-007: a refused mark leaves the star unpressed, shows the strip and the « ! », heard, until the next tap', async ({
    page,
  }) => {
    await recordHeard(page)
    const seeded = await openThePlainpalaisResultsWithEveryWriteRefused(page, [])
    await openTheBoardOfTheFirstResult(page)
    const text = refusal(t('refused.favouriteAdd', { stop }))

    await tapAndHear(page, headerStar(page), announce(text))
    await expect(headerStar(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(headerStar(page)).toBeFocused()
    await expect(messageStrip(page)).toHaveText(text)
    await expect(refusedMark(headerStar(page))).toHaveText(t('favourites.refusedMark'))
    expect(await storedText(page)).toBe(seeded)

    await messageStrip(page).tap()
    await expect(messageStrip(page)).toHaveCount(0)
    await expect(refusedMark(headerStar(page))).toHaveCount(0)
    await expect(headerStar(page)).toHaveAttribute('aria-pressed', 'false')
  })

  test('FR-007: a refused unmark of a result leaves the star pressed, shows the strip and the « ! », heard, until the next tap', async ({
    page,
  }) => {
    await recordHeard(page)
    const seeded = await openThePlainpalaisResultsWithEveryWriteRefused(page, [plainpalaisFavourite])
    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'true')
    const text = refusal(t('refused.favouriteRemove', { stop }))

    await tapAndHear(page, resultStar(page), announce(text))
    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(resultStar(page)).toBeFocused()
    await expect(messageStrip(page)).toHaveText(text)
    await expect(refusedMark(resultStar(page))).toHaveText(t('favourites.refusedMark'))
    expect(await storedText(page)).toBe(seeded)

    await searchField(page).tap()
    await expect(messageStrip(page)).toHaveCount(0)
    await expect(refusedMark(resultStar(page))).toHaveCount(0)
    await expect(searchField(page)).toHaveValue(query)
  })

  test('a favourite marked in one tab shows pressed in another tab of the app, through the storage event', async ({
    page,
    context,
  }) => {
    await openThePlainpalaisResults(page)
    const other = await context.newPage()
    await other.route('**/v1/**', (route) => route.abort('blockedbyclient'))
    await serveStops(other, [StopBoardFixture.Plainpalais], { installClock: false })
    await other.goto('/')
    await searchFromTheCard(other, query)
    await expectTheResultCountHeard(other)
    await expect(resultStar(other)).toHaveAttribute('aria-pressed', 'false')

    await resultStar(page).tap()

    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(resultStar(other)).toHaveAttribute('aria-pressed', 'true')

    await resultStar(other).tap()

    await expect(resultStar(other)).toHaveAttribute('aria-pressed', 'false')
    await expect(resultStar(page)).toHaveAttribute('aria-pressed', 'false')
  })
})

test.describe('002 US1 the star at 100 and 200 % (constitution IX)', () => {
  test.beforeEach(async ({ context }) => {
    await context.clearPermissions()
  })

  test('on the stop header, unpressed then pressed: every target 48 × 48 px, no cut text at 200 %', async ({
    page,
  }) => {
    await openStopBoardThroughTheSearch(page, StopBoardFixture.Plainpalais, query)
    await expectFullTargetsAndNoCutText(page)

    await headerStar(page).tap()
    await expect(headerStar(page)).toHaveAttribute('aria-pressed', 'true')
    await expectFullTargetsAndNoCutText(page)
  })

  test('on the search results, one pressed and two not: every target 48 × 48 px, no cut text at 200 %', async ({
    page,
  }) => {
    await openSearchResultsWithOneStarPressed(page)

    await expectFullTargetsAndNoCutText(page)
  })

  test('refused, with its strip and its « ! »: every target 48 × 48 px, no cut text at 200 %', async ({ page }) => {
    await openSearchWithARefusedStar(page)

    await expectFullTargetsAndNoCutText(page)
    await expect(messageStrip(page)).toBeVisible()
  })
})

const unknownStop = { status: 404, body: { error: { code: 'InvalidRequest', message: 'Unknown stop' } } }
const threeBoards = [StopBoardFixture.Plainpalais, StopBoardFixture.CornavinTpg, StopBoardFixture.VernierVillage]

async function expectTheListAfterTheHouse(page: Page, names: readonly string[]): Promise<void> {
  await goHomeThroughTheHouse(page)
  await expect(favouriteNames(page)).toHaveText(names)
}

test.describe('002 US1 favourites kept on the device (AS-1.4, AS-1.5, FR-004, FR-005, SC-003)', () => {
  test.beforeEach(async ({ context }) => {
    await context.clearPermissions()
  })

  test('AS-1.4: the favourites marked in the search are there after a relaunch, in the same order, offline included', async ({
    page,
  }) => {
    await openSearchResults(page, threeBoards, 'ge')
    await expect(searchResults(page)).toHaveCount(3)
    for (const name of ['village', 'Plainpalais', 'gare Cornavin']) {
      const star = favouriteToggle(searchResultList(page), name)
      await star.tap()
      await expect(star).toHaveAttribute('aria-pressed', 'true')
    }

    const reopened = await relaunch(page, async (fresh) => {
      await serveStops(fresh, threeBoards, { installClock: true })
    })
    await expectTheListAfterTheHouse(reopened, ['village', 'Plainpalais', 'gare Cornavin'])

    const offline = await relaunchOffline(reopened, 60_000)
    await expectTheListAfterTheHouse(offline, ['village', 'Plainpalais', 'gare Cornavin'])
  })

  test('AS-1.5: a favourite whose board answers "no longer in the list" is marked in the list, can be removed with undo, and a later answer that carries it clears the mark', async ({
    page,
  }) => {
    await openWithFavourites(page, [plainpalaisFavourite])
    await failStopBoardRequestsWithStatus(page, unknownStop)
    await goHomeThroughTheHouse(page)
    await expect(removedMark(page, plainpalaisFavourite)).toHaveCount(0)

    await favouriteOpen(page, plainpalaisFavourite).tap()
    await expect(page.locator('.state-title')).toHaveText(t('state.stopNotFound.title'))
    await page.goBack()

    await expect(startHeading(page)).toBeVisible()
    await expect(removedMark(page, plainpalaisFavourite)).toHaveText(t('board.stopNotFoundShort'))
    await expect.poll(async () => (await storedFavourites(page))[0]?.removedFromStopList).toBe(true)
    await startEditing(page)
    await removeControl(page, stop).tap()
    await expect(undoRow(page)).toBeVisible()
    await expect(favouriteOpen(page, plainpalaisFavourite)).toHaveCount(0)
    await undoControl(page, stop).tap()
    await expect(removedMark(page, plainpalaisFavourite)).toHaveText(t('board.stopNotFoundShort'))

    const reopened = await relaunch(page, async (fresh) => {
      await serveTheMorning(fresh)
    })
    await goHomeThroughTheHouse(reopened)
    await expect(removedMark(reopened, plainpalaisFavourite)).toHaveText(t('board.stopNotFoundShort'))
    await favouriteOpen(reopened, plainpalaisFavourite).tap()
    await expect(stopTitle(reopened)).toHaveText(stop)
    await expect(rows(reopened).first()).toBeVisible()
    await reopened.goBack()

    await expect(startHeading(reopened)).toBeVisible()
    await expect(removedMark(reopened, plainpalaisFavourite)).toHaveCount(0)
    await expect.poll(async () => (await storedFavourites(reopened))[0]?.removedFromStopList).toBe(false)
  })
})
