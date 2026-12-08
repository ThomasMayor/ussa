import { BoardView, knownTransportModes, TransportMode } from '@nearby-departures/core'
import { stopDisplayName } from '../src/board/stop-name.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  isStopSearch,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  stopSearchOf,
  test,
} from './api-fixtures.ts'
import { cardAction, cardTitle, departures, searchField } from './announcements.ts'
import { plainpalaisFavourite } from './favourites.ts'
import {
  countGeolocationCalls,
  geolocationCalls,
  PositionLogEntry,
  positionLog,
  runningWatches,
} from './geolocation-calls.ts'
import { menuControl, menuEntry, stopHeader } from './header.ts'
import { apiRequestsOf, recordRequests } from './requests.ts'
import {
  emptyFavouritesTitle,
  expectTheNearbyBoard,
  expectTheStopBoardOf,
  favouriteChoice,
  favouriteOpen,
  favouritesHeading,
  goHomeThroughTheHouse,
  homeLead,
  morningFavourites,
  nearbyChoice,
  openFavouritesFromTheMenu,
  openTheMorningBoard,
  openWithFavourites,
  relaunchOffline,
  relaunchOnline,
  serveTheMorning,
  startHeading,
  stopTitle,
  storedReopenChoice,
  storeOf,
  vernierFavourite,
} from './start.ts'
import { readStoredClientStore, relaunch, seedClientStore } from './store.ts'

import {
  expectTheStartScreenListing,
  minute,
  startHeaderSearch,
  startSearch,
  StartWay,
  startWayName,
  takeTheDirectWay,
  viewButton,
} from './start-scenarios.ts'

test.describe('002 US2 start on what I need', () => {
  for (const way of [StartWay.NearbyBoard, StartWay.FromStart, StartWay.FromFavourites, StartWay.AtLaunch]) {
    test(`AS-2.1 from ${startWayName(way)}: Page d'accueil offers the stops nearby and each favourite by name, locality and modes, in the rider's order`, async ({
      page,
    }) => {
      await takeTheDirectWay(page, way)

      await expectTheStartScreenListing(page, morningFavourites)
    })
  }

  test("AS-2.2: a favourite picked on Page d'accueil opens its stop board, with its departures, its freshness, its refresh and the house as its way back", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await goHomeThroughTheHouse(page)

    await favouriteOpen(page, plainpalaisFavourite).tap()

    await expectTheStopBoardOf(page, plainpalaisFavourite)
    await expect(stopHeader(page).locator('.stop-status')).toHaveText(
      t('board.stopSub', { locality: 'Genève', status: t('board.live') }),
    )
    await expect(homeLead(page)).toHaveAccessibleName(t('start.title'))
    await expect(stopHeader(page).getByRole('button', { name: t('board.back'), exact: true })).toHaveCount(0)
    const refreshed = page.waitForRequest(`**/v1/stops/${encodeURIComponent(plainpalaisFavourite.id)}/departures*`)
    await page.clock.fastForward('01:01')
    await refreshed
  })

  test("AS-2.3: the stops nearby picked on Page d'accueil open the nearby board on its list, with the position and the modes chosen in Paramètres", async ({
    page,
  }) => {
    await seedClientStore(page, {
      ...storeOf(morningFavourites),
      shownModes: knownTransportModes.filter((mode) => mode !== TransportMode.Boat),
    })
    const nearbyRequests = await serveTheMorning(page)
    await page.goto('/')
    await expectTheNearbyBoard(page)
    await goHomeThroughTheHouse(page)
    const askedBefore = nearbyRequests.length

    await nearbyChoice(page).tap()

    await expect(departures(page)).toBeFocused()
    await expect(viewButton(page, t('board.view.byLine'))).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => nearbyRequests.length).toBeGreaterThan(askedBefore)
    expect(nearbyRequests.at(-1)).toMatchObject({ latitude: 46.2047, longitude: 6.143, hiddenModes: ['Boat'] })
  })

  test('AS-2.4: with no favourite at all, the app opens on the nearby board with zero taps', async ({ page }) => {
    await openWithFavourites(page, [])

    await expectTheNearbyBoard(page)
    await expect(startHeading(page)).toHaveCount(0)
  })

  test("AS-2.5: offline, Page d'accueil shows the whole list, and a favourite other than the reopen board opens on 001's offline card", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    const offline = await relaunchOffline(page, minute)
    await expect(homeLead(offline)).toBeVisible()

    await goHomeThroughTheHouse(offline)
    await expectTheStartScreenListing(offline, morningFavourites)
    await favouriteOpen(offline, vernierFavourite).tap()

    await expect(stopTitle(offline)).toHaveText('village')
    await expect(cardTitle(offline)).toHaveText(t('state.offline.title'))
  })

  test("FR-008e: with no favourite, Page d'accueil says how to mark a stop under its own search button, and Favoris offers the search on its card", async ({
    page,
  }) => {
    await openWithFavourites(page, [])
    await expectTheNearbyBoard(page)
    await goHomeThroughTheHouse(page)

    await expect(nearbyChoice(page)).toBeVisible()
    await expect(emptyFavouritesTitle(page)).toBeVisible()
    await expect(startHeaderSearch(page)).toHaveCount(0)
    await expect(page.locator('main.start-screen .state-actions')).toHaveCount(0)
    await startSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await page.goBack()
    await expect(startSearch(page)).toBeFocused()

    await openFavouritesFromTheMenu(page)
    await expect(emptyFavouritesTitle(page)).toBeVisible()
    await expect(nearbyChoice(page)).toHaveCount(0)
    await cardAction(page, t('search.placeholder')).tap()
    await expect(searchField(page)).toBeFocused()
  })

  test("FR-008e: with favourites, Page d'accueil keeps its search button under the stops nearby, none in its header, and Favoris offers none", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await goHomeThroughTheHouse(page)

    await expect(startSearch(page)).toBeVisible()
    await expect(startHeaderSearch(page)).toHaveCount(0)
    await openFavouritesFromTheMenu(page)
    await expect(
      page.locator('main.favourites-screen').getByRole('button', { name: t('search.placeholder') }),
    ).toHaveCount(0)
    await page.goBack()
    await expect(startHeading(page)).toBeVisible()
    await startSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await page.goBack()
    await expect(startSearch(page)).toBeFocused()
  })

  test("FR-011b: no position asked on a favourite's board, at launch, after a relaunch or opened from Page d'accueil; the stops nearby then ask it once, before the nearby request", async ({
    page,
  }) => {
    await countGeolocationCalls(page)
    await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
    await expectTheStopBoardOf(page, plainpalaisFavourite)
    expect(await geolocationCalls(page)).toBe(0)

    const reopened = await relaunch(page, async (fresh) => {
      await countGeolocationCalls(fresh)
      await serveTheMorning(fresh)
    })
    await expectTheStopBoardOf(reopened, plainpalaisFavourite)
    await goHomeThroughTheHouse(reopened)
    await favouriteOpen(reopened, vernierFavourite).tap()
    await expectTheStopBoardOf(reopened, vernierFavourite)
    expect(await geolocationCalls(reopened)).toBe(0)

    await goHomeThroughTheHouse(reopened)
    await nearbyChoice(reopened).tap()

    await expectTheNearbyBoard(reopened)
    await expect.poll(() => positionLog(reopened)).toContain(PositionLogEntry.NearbyRequest)
    const log = await positionLog(reopened)
    expect(log.filter((entry) => entry === PositionLogEntry.CurrentPosition)).toHaveLength(1)
    expect(log.indexOf(PositionLogEntry.CurrentPosition)).toBeLessThan(log.indexOf(PositionLogEntry.NearbyRequest))
  })

  test("FR-011b: from a favourite's board at launch, the search opened from Page d'accueil asks the position for its results, Page d'accueil looks for none (006 FR-031), and the stops nearby ask it again before their nearby request", async ({
    page,
  }) => {
    await countGeolocationCalls(page)
    await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
    await expectTheStopBoardOf(page, plainpalaisFavourite)
    await goHomeThroughTheHouse(page)
    expect(await geolocationCalls(page)).toBe(0)

    await startSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await expect.poll(() => positionLog(page)).toContain(PositionLogEntry.CurrentPosition)
    const searched = page.waitForRequest(isStopSearch)
    await searchField(page).fill('vernier')

    expect(stopSearchOf(await searched)?.position).toBeDefined()
    await page.goBack()
    await expect(startHeading(page)).toBeVisible()
    await expect.poll(() => runningWatches(page)).toBe(0)
    await nearbyChoice(page).tap()
    await expectTheNearbyBoard(page)
    await expect.poll(() => positionLog(page)).toContain(PositionLogEntry.NearbyRequest)
    const log = await positionLog(page)
    expect(log.filter((entry) => entry === PositionLogEntry.CurrentPosition)).toHaveLength(2)
    expect(log.lastIndexOf(PositionLogEntry.CurrentPosition)).toBeLessThan(log.indexOf(PositionLogEntry.NearbyRequest))
  })

  test('SC-001: any favourite in 2 taps from the launch nearby board, the reopen favourite with zero taps', async ({
    page,
  }) => {
    await openTheMorningBoard(page)

    await homeLead(page).tap()
    await favouriteOpen(page, vernierFavourite).tap()

    await expectTheStopBoardOf(page, vernierFavourite)
    await expect.poll(() => storedReopenChoice(page)).toBe(vernierFavourite.id)
    const reopened = await relaunchOnline(page)
    await expectTheStopBoardOf(reopened, vernierFavourite)
  })

  test('SC-001: any favourite in 2 taps from a nearby state card (location denied)', async ({ page }) => {
    await page.context().clearPermissions()
    await openWithFavourites(page, morningFavourites)
    await expect(cardTitle(page)).toHaveText(t('state.locationDenied.title'))

    await homeLead(page).tap()
    await favouriteOpen(page, plainpalaisFavourite).tap()

    await expectTheStopBoardOf(page, plainpalaisFavourite)
  })

  test("SC-004 and FR-013: Page d'accueil and Favoris ask for nothing over two refresh intervals, and no request carries a favourite outside the path of the board opened", async ({
    page,
  }) => {
    const recorded = recordRequests(page)
    await openTheMorningBoard(page)
    await goHomeThroughTheHouse(page)
    const onStart = apiRequestsOf(recorded).length

    await page.clock.fastForward('01:01')
    await page.clock.fastForward('01:01')
    expect(apiRequestsOf(recorded)).toHaveLength(onStart)
    await menuControl(page).tap()
    await menuEntry(page, t('favourites.title')).tap()
    await expect(favouritesHeading(page)).toBeFocused()
    await page.clock.fastForward('01:01')
    await page.clock.fastForward('01:01')
    expect(apiRequestsOf(recorded)).toHaveLength(onStart)

    await favouriteOpen(page, vernierFavourite).tap()
    await expectTheStopBoardOf(page, vernierFavourite)

    const openedPath = `/v1/stops/${encodeURIComponent(vernierFavourite.id)}/departures`
    const carriers = apiRequestsOf(recorded).filter(({ url, body }) => {
      const text = `${decodeURIComponent(url)} ${JSON.stringify(body ?? null)}`
      const carries = morningFavourites.some(
        ({ id, name }) => text.includes(id) || text.includes(stopDisplayName(name)),
      )

      return carries && new URL(url).pathname !== openedPath
    })
    expect(carriers).toEqual([])
    expect(apiRequestsOf(recorded).filter(({ url }) => new URL(url).pathname === openedPath)).toHaveLength(1)
  })

  test('AS-2.8 opens again on the view the rider chose last', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(viewButton(page, t('board.view.byLine'))).toHaveAttribute('aria-pressed', 'true')

    await viewButton(page, t('board.view.byStop')).tap()
    await expect.poll(async () => (await readStoredClientStore(page)).boardView).toBe(BoardView.ByStop)

    const reopened = await relaunch(page, async (fresh) => {
      await serveNearbyBoard(fresh, NearbyFixture.CornavinBelAir)
    })

    await expect(viewButton(reopened, t('board.view.byStop'))).toHaveAttribute('aria-pressed', 'true')
    await expect(reopened.locator('.stop-group-name').first()).toBeVisible()

    await viewButton(reopened, t('board.view.byLine')).tap()
    await expect.poll(async () => (await readStoredClientStore(reopened)).boardView).toBe(BoardView.ByLine)
  })
})
