import { ApiErrorCode, type FavouriteStop, isKnownTransportMode, never, StartChoiceKind } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { modeLabel } from '../src/board/mode-label.ts'
import { stopDisplayName, stopLocality } from '../src/board/stop-name.ts'
import { conjunctionText } from '../src/i18n/list.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  failStopBoardRequestsWithStatus,
  networkFailureAnswer,
} from './api-fixtures.ts'
import { cardTitle, searchField, searchResultList, searchResults, stopSearch } from './announcements.ts'
import { favouriteToggle, plainpalaisFavourite } from './favourites.ts'
import { nearbyHeaderSearch, stopHeader } from './header.ts'
import {
  expectTheNearbyBoard,
  expectTheStopBoardOf,
  favouriteChoice,
  favouriteNames,
  favouriteOpen,
  goHomeThroughTheHouse,
  goneFavourite,
  homeControl,
  homeLead,
  morningFavourites,
  nearbyChoice,
  openFavouritesFromTheMenu,
  openTheMorningBoard,
  openWithFavourites,
  removeControl,
  serveTheMorning,
  startEditing,
  startHeading,
  storedReopenChoice,
  storeOf,
  undoRow,
  vernierFavourite,
} from './start.ts'
import { seedClientStore, storedFavouriteStops } from './store.ts'

export const minute = 60_000
export const serverFailure = {
  status: 500,
  body: { error: { code: ApiErrorCode.ServerError, message: 'Server error' } },
}
export const stopIndexFailure = {
  status: 503,
  body: { error: { code: ApiErrorCode.StopIndexUnavailable, message: 'The stop index is not loaded yet' } },
}

export function viewButton(page: Page, label: string) {
  return page.getByRole('group', { name: t('board.view') }).getByRole('button', { name: label, exact: true })
}

export function minutesAgo(minutes: number): string {
  return t('age.minutes', { n: minutes })
}

export function modesText(favourite: FavouriteStop): string {
  return conjunctionText(favourite.modes.filter(isKnownTransportMode).map(modeLabel))
}

export async function expectTheStartScreenListing(page: Page, favourites: readonly FavouriteStop[]): Promise<void> {
  await expect(startHeading(page)).toBeVisible()
  await expect(nearbyChoice(page)).toContainText(t('start.nearby'))
  await expect(favouriteNames(page)).toHaveText(favourites.map(({ name }) => stopDisplayName(name)))

  for (const favourite of favourites) {
    await expect(favouriteOpen(page, favourite).locator('.search-result-locality')).toHaveText(
      stopLocality(favourite.name) ?? '',
    )
    await expect(favouriteOpen(page, favourite).locator('.visually-hidden')).toHaveText(modesText(favourite))
  }
}

export function startSearch(page: Page) {
  return page
    .locator('main.start-screen .start-choices')
    .getByRole('button', { name: t('search.placeholder'), exact: true })
}

export function startHeaderSearch(page: Page) {
  return page.locator('main.start-screen header').getByRole('button', { name: t('search.placeholder'), exact: true })
}

export async function searchFromTheNearbyHeader(page: Page, query: string): Promise<void> {
  await nearbyHeaderSearch(page).tap()
  await searchField(page).fill(query)
  await expect(searchResults(page).first()).toBeVisible()
}

export enum StartWay {
  NearbyBoard = 'NearbyBoard',
  FromStart = 'FromStart',
  FromFavourites = 'FromFavourites',
  AtLaunch = 'AtLaunch',
}

export function startWayName(way: StartWay): string {
  switch (way) {
    case StartWay.NearbyBoard:
      return 'the nearby board, by its house'
    case StartWay.FromStart:
      return "a favourite's board opened from Page d'accueil, by its house in place of the chevron"
    case StartWay.FromFavourites:
      return "a favourite's board opened from Favoris, by its own house after the title"
    case StartWay.AtLaunch:
      return "a favourite's board opened at launch, by its house in place of the chevron"
    default:
      return never(way)
  }
}

export async function takeTheDirectWay(page: Page, way: StartWay): Promise<void> {
  switch (way) {
    case StartWay.NearbyBoard:
      await openTheMorningBoard(page)
      await homeLead(page).tap()
      return
    case StartWay.FromStart:
      await openTheMorningBoard(page)
      await goHomeThroughTheHouse(page)
      await favouriteOpen(page, plainpalaisFavourite).tap()
      await expectTheStopBoardOf(page, plainpalaisFavourite)
      await homeLead(page).tap()
      return
    case StartWay.FromFavourites:
      await openTheMorningBoard(page)
      await openFavouritesFromTheMenu(page)
      await favouriteOpen(page, plainpalaisFavourite).tap()
      await expectTheStopBoardOf(page, plainpalaisFavourite)
      await homeControl(page).tap()
      return
    case StartWay.AtLaunch:
      await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
      await expectTheStopBoardOf(page, plainpalaisFavourite)
      await homeLead(page).tap()
      return
    default:
      return never(way)
  }
}

export enum ReachedThrough {
  Start = 'Start',
  Favourites = 'Favourites',
  Search = 'Search',
}

export function reachedThroughName(way: ReachedThrough): string {
  switch (way) {
    case ReachedThrough.Start:
      return "Page d'accueil"
    case ReachedThrough.Favourites:
      return 'Favoris'
    case ReachedThrough.Search:
      return 'the search'
    default:
      return never(way)
  }
}

export async function openVernierThrough(page: Page, way: ReachedThrough): Promise<void> {
  switch (way) {
    case ReachedThrough.Start:
      await goHomeThroughTheHouse(page)
      await favouriteOpen(page, vernierFavourite).tap()
      return
    case ReachedThrough.Favourites:
      await openFavouritesFromTheMenu(page)
      await favouriteOpen(page, vernierFavourite).tap()
      return
    case ReachedThrough.Search:
      await searchFromTheNearbyHeader(page, 'vernier')
      await searchResults(page).first().tap()
      return
    default:
      return never(way)
  }
}

export enum NearbyReopen {
  NearbyAnsweredLast = 'NearbyAnsweredLast',
  NoBoardAnswered = 'NoBoardAnswered',
  UnmarkedFromTheSearch = 'UnmarkedFromTheSearch',
  RemovedOnStart = 'RemovedOnStart',
  GoneFromTheStopList = 'GoneFromTheStopList',
  NotAFavouriteLast = 'NotAFavouriteLast',
}

export function nearbyReopenName(reopen: NearbyReopen): string {
  switch (reopen) {
    case NearbyReopen.NearbyAnsweredLast:
      return 'the nearby board answered after the reopen favourite'
    case NearbyReopen.NoBoardAnswered:
      return 'no board answered yet'
    case NearbyReopen.UnmarkedFromTheSearch:
      return 'the reopen favourite unmarked from the search'
    case NearbyReopen.RemovedOnStart:
      return "the reopen favourite removed from the list on Page d'accueil, the undo not used"
    case NearbyReopen.GoneFromTheStopList:
      return 'the reopen favourite gone from the stop list'
    case NearbyReopen.NotAFavouriteLast:
      return 'a stop board of a stop that is not a favourite shown last'
    default:
      return never(reopen)
  }
}

export async function leaveTheAppAfter(page: Page, reopen: NearbyReopen): Promise<void> {
  switch (reopen) {
    case NearbyReopen.NearbyAnsweredLast:
      await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
      await expectTheStopBoardOf(page, plainpalaisFavourite)
      await goHomeThroughTheHouse(page)
      await nearbyChoice(page).tap()
      await expectTheNearbyBoard(page)
      await expect.poll(() => storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
      return
    case NearbyReopen.NoBoardAnswered:
      await seedClientStore(page, storeOf(morningFavourites))
      await serveTheMorning(page)
      await failNearbyRequestsWithNetworkError(page)
      await page.goto('/')
      await expect(cardTitle(page)).toHaveText(t('state.serverUnreachable.title'))
      expect(await storedReopenChoice(page)).toBeUndefined()
      return
    case NearbyReopen.UnmarkedFromTheSearch: {
      await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
      await expectTheStopBoardOf(page, plainpalaisFavourite)
      await stopSearch(page).tap()
      await searchField(page).fill('plainp')
      const star = favouriteToggle(searchResultList(page), 'Plainpalais')
      await star.tap()
      await expect(star).toHaveAttribute('aria-pressed', 'false')
      return
    }
    case NearbyReopen.RemovedOnStart:
      await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
      await expectTheStopBoardOf(page, plainpalaisFavourite)
      await goHomeThroughTheHouse(page)
      await startEditing(page)
      await removeControl(page, 'Plainpalais').tap()
      await expect(undoRow(page)).toBeVisible()
      return
    case NearbyReopen.GoneFromTheStopList:
      await openWithFavourites(page, [goneFavourite, ...morningFavourites], favouriteChoice(goneFavourite))
      await expect(cardTitle(page)).toHaveText(t('state.stopNotFound.title'))
      await expect.poll(async () => (await storedFavouriteStops(page))[0]?.removedFromStopList).toBe(true)
      return
    case NearbyReopen.NotAFavouriteLast:
      await openWithFavourites(page, [plainpalaisFavourite])
      await expectTheNearbyBoard(page)
      await expect.poll(() => storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
      await searchFromTheNearbyHeader(page, 'vernier')
      await searchResults(page).first().tap()
      await expectTheStopBoardOf(page, vernierFavourite)
      await expect(favouriteToggle(stopHeader(page), 'village')).toHaveAttribute('aria-pressed', 'false')
      return
    default:
      return never(reopen)
  }
}

export enum NoAnswerOnScreen {
  Offline = 'Offline',
  Failure = 'Failure',
}

export function noAnswerName(state: NoAnswerOnScreen): string {
  switch (state) {
    case NoAnswerOnScreen.Offline:
      return 'the offline card'
    case NoAnswerOnScreen.Failure:
      return 'a failure card'
    default:
      return never(state)
  }
}

export async function showTheStopBoardWithoutAnAnswer(page: Page, state: NoAnswerOnScreen): Promise<void> {
  switch (state) {
    case NoAnswerOnScreen.Offline:
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
      })
      await page.route('**/v1/stops/*/departures*', networkFailureAnswer)
      return
    case NoAnswerOnScreen.Failure:
      await failStopBoardRequestsWithStatus(page, serverFailure)
      return
    default:
      return never(state)
  }
}

export function noAnswerTitle(state: NoAnswerOnScreen): string {
  switch (state) {
    case NoAnswerOnScreen.Offline:
      return t('state.offline.title')
    case NoAnswerOnScreen.Failure:
      return t('state.serverError.title')
    default:
      return never(state)
  }
}
