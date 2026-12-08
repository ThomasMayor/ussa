import { ApiErrorCode, type KnownTransportMode, never, TransportMode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { modesLabel } from '../src/board/mode-label.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import {
  controlStopSearches,
  expect,
  failNearbyRequestsWithStatus,
  failStopBoardRequestsWithStatus,
  failureAnswer,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
} from './api-fixtures.ts'
import {
  cardTitle,
  holdGeolocation,
  holdNearbyRequests,
  pickStopThroughTheSearch,
  refreshOnce,
  rows,
  searchField,
  searchResults,
  serveBoardOfAge,
  serveEmptyBoard,
} from './announcements.ts'
import { Face, serveFallbackFace, watchFaces } from './fonts.ts'
import { backFromSettings, failureBanner, hideModes, nearbyHeaderSearch, openSettings } from './header.ts'
import { largeTextScreens002 } from './large-text-screens-002.ts'
import { largeTextScreens003 } from './large-text-screens-003.ts'
import { largeTextScreens006 } from './large-text-screens-006.ts'

export interface LargeTextEntry {
  name: string
  open: (page: Page) => Promise<void>
}

enum LargeTextScreen {
  BoardByLine = 'BoardByLine',
  BoardByStop = 'BoardByStop',
  TrainsHidden = 'TrainsHidden',
  BannerOverBoard = 'BannerOverBoard',
  StopBoard = 'StopBoard',
  SearchHint = 'SearchHint',
  SearchResults = 'SearchResults',
  SearchFailure = 'SearchFailure',
  NoStopNearby = 'NoStopNearby',
  NoStopEmptiedByTheFilter = 'NoStopEmptiedByTheFilter',
  NoStopWithTwoModesHidden = 'NoStopWithTwoModesHidden',
  EmptyBoard = 'EmptyBoard',
  NoPositionFix = 'NoPositionFix',
  LocationDenied = 'LocationDenied',
  RemovedStop = 'RemovedStop',
  Quota = 'Quota',
  Locating = 'Locating',
  Loading = 'Loading',
  FailureCard = 'FailureCard',
  Activation = 'Activation',
}

const largeTextScreens001: readonly LargeTextScreen[] = [
  LargeTextScreen.BoardByLine,
  LargeTextScreen.BoardByStop,
  LargeTextScreen.TrainsHidden,
  LargeTextScreen.BannerOverBoard,
  LargeTextScreen.StopBoard,
  LargeTextScreen.SearchHint,
  LargeTextScreen.SearchResults,
  LargeTextScreen.SearchFailure,
  LargeTextScreen.NoStopNearby,
  LargeTextScreen.NoStopEmptiedByTheFilter,
  LargeTextScreen.NoStopWithTwoModesHidden,
  LargeTextScreen.EmptyBoard,
  LargeTextScreen.NoPositionFix,
  LargeTextScreen.LocationDenied,
  LargeTextScreen.RemovedStop,
  LargeTextScreen.Quota,
  LargeTextScreen.Locating,
  LargeTextScreen.Loading,
  LargeTextScreen.FailureCard,
  LargeTextScreen.Activation,
]

function screenName(screen: LargeTextScreen): string {
  switch (screen) {
    case LargeTextScreen.BoardByLine:
      return 'the nearby board by line'
    case LargeTextScreen.BoardByStop:
      return 'the nearby board by stop'
    case LargeTextScreen.TrainsHidden:
      return 'the board with trains hidden in Paramètres'
    case LargeTextScreen.BannerOverBoard:
      return 'a failure banner with its age over an old board, under the two-line stale pill'
    case LargeTextScreen.StopBoard:
      return 'the stop board'
    case LargeTextScreen.SearchHint:
      return 'the search with its hint'
    case LargeTextScreen.SearchResults:
      return 'the search results'
    case LargeTextScreen.SearchFailure:
      return 'the search failure card'
    case LargeTextScreen.NoStopNearby:
      return 'the no-stop card with its rings'
    case LargeTextScreen.NoStopEmptiedByTheFilter:
      return 'the no-stop card emptied by hiding trains in Paramètres, with its three actions'
    case LargeTextScreen.NoStopWithTwoModesHidden:
      return 'the no-stop card with two modes hidden in Paramètres'
    case LargeTextScreen.EmptyBoard:
      return 'the empty board card'
    case LargeTextScreen.NoPositionFix:
      return 'the no position fix card'
    case LargeTextScreen.LocationDenied:
      return 'the location denied card'
    case LargeTextScreen.RemovedStop:
      return 'the removed stop card'
    case LargeTextScreen.Quota:
      return 'the quota card'
    case LargeTextScreen.Locating:
      return 'the locating card with its steps'
    case LargeTextScreen.Loading:
      return 'the loading card with its steps'
    case LargeTextScreen.FailureCard:
      return 'the provider-down failure card'
    case LargeTextScreen.Activation:
      return 'the activation screen'
    default:
      return never(screen)
  }
}

export function faceName(face: Face): string {
  switch (face) {
    case Face.Shipped:
      return 'shipped'
    case Face.Fallback:
      return 'fallback'
    default:
      return never(face)
  }
}

const minute = 60_000
const serverFailure = { status: 500, body: { error: { code: ApiErrorCode.ServerError, message: 'Server error' } } }
const providerDown = {
  status: 503,
  body: { error: { code: ApiErrorCode.ProviderUnavailable, message: 'The provider does not answer' } },
}
const quotaReached = {
  status: 429,
  body: { error: { code: ApiErrorCode.QuotaReached, message: 'Quota reached', retryAfterSeconds: 900 } },
}
const unknownStop = { status: 404, body: { error: { code: ApiErrorCode.InvalidRequest, message: 'Unknown stop' } } }
const radius = numberText(300)
const twoHiddenModes: readonly KnownTransportMode[] = [TransportMode.Boat, TransportMode.CableTransport]

export async function holdTheTime(page: Page): Promise<void> {
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()))
}

export async function serveTheFace(page: Page, face: Face): Promise<() => Promise<void>> {
  const faces = watchFaces(page)
  if (face === Face.Fallback) {
    await serveFallbackFace(page)
  }

  return async () => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await expect.poll(() => faces.served().length).toBeGreaterThan(0)
    expect(new Set(faces.served())).toEqual(new Set([face]))
  }
}

async function openBoard(page: Page, fixture: NearbyFixture): Promise<void> {
  await serveNearbyBoard(page, fixture)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

async function openTheSearchOverABoard(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
  await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: false })
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
  await nearbyHeaderSearch(page).tap()
  await expect(searchField(page)).toBeFocused()
}

export async function openNoStopNearby(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
  await openActivated(page)
  await expect(cardTitle(page)).toHaveText(t('state.noStopNearby.title', { radius }))
}

export async function openNoStopWithTwoModesHidden(page: Page): Promise<void> {
  await openNoStopNearby(page)
  await openSettings(page)
  await hideModes(page, twoHiddenModes)
  await backFromSettings(page)
  await expect(cardTitle(page)).toHaveText(
    t('state.noStopNearby.titleHidden', { modes: modesLabel(twoHiddenModes), radius }),
  )
}

function cardActions(page: Page): Locator {
  return page.locator('.state-actions button.state-action')
}

async function openScreen(page: Page, screen: LargeTextScreen): Promise<void> {
  switch (screen) {
    case LargeTextScreen.BoardByLine:
      await openBoard(page, NearbyFixture.CornavinBelAir)
      return
    case LargeTextScreen.BoardByStop:
      await openBoard(page, NearbyFixture.CornavinBelAir)
      await page
        .getByRole('group', { name: t('board.view') })
        .getByRole('button', { name: t('board.view.byStop') })
        .tap()
      await expect(page.locator('.stop-group-name').first()).toBeVisible()
      return
    case LargeTextScreen.TrainsHidden:
      await openBoard(page, NearbyFixture.CornavinBoth)
      await openSettings(page)
      await hideModes(page, [TransportMode.Train])
      await backFromSettings(page)
      await expect(rows(page).first()).toBeVisible()
      await expect(page.locator('.board-notice')).toHaveText(t('board.modesHidden', { modes: t('mode.many.train') }))
      return
    case LargeTextScreen.BannerOverBoard:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await serveBoardOfAge(page, NearbyFixture.BelAir, 57 * minute)
      await openActivated(page)
      await expect(rows(page).first()).toBeVisible()
      await failNearbyRequestsWithStatus(page, serverFailure)
      await refreshOnce(page, '01:01')
      await expect(failureBanner(page)).toHaveText(t('board.banner.serverError', { age: t('age.minutes', { n: 58 }) }))
      await expect(page.locator('.board-header .data-age-top')).toHaveText(t('board.staleShort'))
      return
    case LargeTextScreen.StopBoard:
      await openTheSearchOverABoard(page)
      await searchField(page).fill('cornavin')
      await searchResults(page).first().tap()
      await expect(page.locator('header.stop-header')).toBeVisible()
      await expect(rows(page).first()).toBeVisible()
      return
    case LargeTextScreen.SearchHint:
      await openTheSearchOverABoard(page)
      await expect(page.locator('p.search-hint')).toBeVisible()
      return
    case LargeTextScreen.SearchResults:
      await openTheSearchOverABoard(page)
      await searchField(page).fill('cornavin')
      await expect(searchResults(page).first()).toBeVisible()
      return
    case LargeTextScreen.SearchFailure: {
      await openTheSearchOverABoard(page)
      const searches = await controlStopSearches(page)
      searches.failWith(failureAnswer(serverFailure))
      await searchField(page).fill('cornavin')
      await expect(page.locator('.search-screen .state-title')).toHaveText(t('search.failed.title'))
      return
    }
    case LargeTextScreen.NoStopNearby:
      await openNoStopNearby(page)
      await expect(page.locator('.radius-rings-in-card')).toBeVisible()
      return
    case LargeTextScreen.NoStopEmptiedByTheFilter:
      await openBoard(page, NearbyFixture.CornavinStations)
      await openSettings(page)
      await hideModes(page, [TransportMode.Train])
      await backFromSettings(page)
      await expect(cardTitle(page)).toHaveText(
        t('state.noStopNearby.titleHidden', { modes: modesLabel([TransportMode.Train]), radius }),
      )
      await expect(cardActions(page)).toHaveText([
        t('state.action.showAllModes'),
        t('state.action.widen', { radius: numberText(600) }),
        t('search.placeholder'),
      ])
      return
    case LargeTextScreen.NoStopWithTwoModesHidden:
      await openNoStopWithTwoModesHidden(page)
      return
    case LargeTextScreen.EmptyBoard:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await serveEmptyBoard(page)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.emptyBoard.title'))
      return
    case LargeTextScreen.NoPositionFix:
      await page.context().setGeolocation(null)
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.noFix.title'))
      await expect(cardActions(page)).toHaveText([
        t('state.action.retry'),
        t('state.action.chooseOnMap'),
        t('search.placeholder'),
      ])
      return
    case LargeTextScreen.LocationDenied:
      await page.context().clearPermissions()
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.locationDenied.title'))
      return
    case LargeTextScreen.RemovedStop:
      await page.context().clearPermissions()
      await pickStopThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp', () =>
        failStopBoardRequestsWithStatus(page, unknownStop),
      )
      await expect(cardTitle(page)).toHaveText(t('state.stopNotFound.title'))
      return
    case LargeTextScreen.Quota:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await failNearbyRequestsWithStatus(page, quotaReached)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.quota.title'))
      return
    case LargeTextScreen.Locating:
      await holdGeolocation(page)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.locating.title'))
      await expect(page.locator('.loading-steps')).toBeVisible()
      return
    case LargeTextScreen.Loading:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await holdNearbyRequests(page)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.loading.title'))
      await expect(page.locator('.loading-steps')).toBeVisible()
      return
    case LargeTextScreen.FailureCard:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await failNearbyRequestsWithStatus(page, providerDown)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.providerDown.title'))
      return
    case LargeTextScreen.Activation:
      await page.goto('/')
      await expect(cardTitle(page)).toHaveText(t('state.notActivated.title'))
      return
    default:
      return never(screen)
  }
}

export const largeTextScreens: readonly LargeTextEntry[] = [
  ...largeTextScreens001.map((screen) => ({
    name: screenName(screen),
    open: (page: Page) => openScreen(page, screen),
  })),
  ...largeTextScreens002,
  ...largeTextScreens003,
  ...largeTextScreens006,
]
