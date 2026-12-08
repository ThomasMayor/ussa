import { StartChoiceKind } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import { expect, failStopBoardRequestsWithStatus, serveStops, StopBoardFixture, test } from './api-fixtures.ts'
import { cardTitle, searchResults } from './announcements.ts'
import { favouriteToggle, plainpalaisFavourite } from './favourites.ts'
import { failureBanner, nearbyHeader, stopHeader } from './header.ts'
import {
  expectTheNearbyBoard,
  expectTheStopBoardOf,
  favouriteChoice,
  favouriteNames,
  favouriteOpen,
  goHomeThroughTheHouse,
  keptFavouriteBoardStop,
  morningFavourites,
  openTheMorningBoard,
  openWithFavourites,
  pageTime,
  relaunchOffline,
  relaunchOnline,
  removeControl,
  serveTheMorning,
  startEditing,
  startHeading,
  stopTitle,
  storedReopenChoice,
  storeOf,
  undoControl,
  vernierFavourite,
} from './start.ts'
import { relaunch, seedClientStore, storedFavouriteStops } from './store.ts'

import {
  leaveTheAppAfter,
  minute,
  minutesAgo,
  NearbyReopen,
  nearbyReopenName,
  noAnswerName,
  NoAnswerOnScreen,
  noAnswerTitle,
  openVernierThrough,
  ReachedThrough,
  reachedThroughName,
  searchFromTheNearbyHeader,
  serverFailure,
  showTheStopBoardWithoutAnAnswer,
  stopIndexFailure,
} from './start-scenarios.ts'

test.describe('002 US2 the reopen board (AS-2.6, AS-2.7, FR-008a, FR-008d)', () => {
  for (const way of [ReachedThrough.Start, ReachedThrough.Favourites, ReachedThrough.Search]) {
    test(`AS-2.6: a favourite's board that answered last, reached through ${reachedThroughName(way)}, is where the app opens again offline, as last kept, with its age and the offline banner`, async ({
      page,
    }) => {
      await openTheMorningBoard(page)
      await openVernierThrough(page, way)
      await expectTheStopBoardOf(page, vernierFavourite)
      await expect.poll(() => keptFavouriteBoardStop(page)).toBe(vernierFavourite.id)

      const reopened = await relaunchOffline(page, 3 * minute)

      await expectTheStopBoardOf(reopened, vernierFavourite)
      await expect(failureBanner(reopened)).toHaveText(t('board.banner.offline', { age: minutesAgo(3) }))
      await expect(startHeading(reopened)).toHaveCount(0)
    })
  }

  test('AS-2.6: an offline relaunch right after the first answer of the reopen favourite shows that answer, marked offline', async ({
    page,
  }) => {
    await openWithFavourites(page, morningFavourites, favouriteChoice(vernierFavourite))
    await expectTheStopBoardOf(page, vernierFavourite)
    await expect.poll(() => keptFavouriteBoardStop(page)).toBe(vernierFavourite.id)

    const reopened = await relaunchOffline(page, 0)

    await expectTheStopBoardOf(reopened, vernierFavourite)
    await expect(failureBanner(reopened)).toHaveText(t('board.banner.offlineRecent'))
  })

  test("FR-008d: a relaunch on the reopen favourite whose board answers that the stop list is loading shows its kept board with its age under 001's banner", async ({
    page,
  }) => {
    await openWithFavourites(page, morningFavourites, favouriteChoice(vernierFavourite))
    await expectTheStopBoardOf(page, vernierFavourite)
    await expect.poll(() => keptFavouriteBoardStop(page)).toBe(vernierFavourite.id)
    const later = (await pageTime(page)) + 5 * minute

    const reopened = await relaunch(page, async (fresh) => {
      await fresh.clock.install({ time: new Date(later) })
      await serveStops(fresh, [StopBoardFixture.VernierVillage], { installClock: false })
      await failStopBoardRequestsWithStatus(fresh, stopIndexFailure)
    })

    await expectTheStopBoardOf(reopened, vernierFavourite)
    await expect(failureBanner(reopened)).toHaveText(t('board.banner.stopIndexLoading', { age: minutesAgo(5) }))
  })

  for (const reopen of [
    NearbyReopen.NearbyAnsweredLast,
    NearbyReopen.NoBoardAnswered,
    NearbyReopen.UnmarkedFromTheSearch,
    NearbyReopen.RemovedOnStart,
    NearbyReopen.GoneFromTheStopList,
    NearbyReopen.NotAFavouriteLast,
  ]) {
    test(`AS-2.7: after ${nearbyReopenName(reopen)}, the app opens again on the nearby board with zero taps`, async ({
      page,
    }) => {
      await leaveTheAppAfter(page, reopen)

      const reopened = await relaunchOnline(page)

      await expectTheNearbyBoard(reopened)
    })
  }

  test('the removal of the reopen favourite undone: the app still opens on it, and offline before its next answer on the offline card', async ({
    page,
  }) => {
    await openWithFavourites(page, morningFavourites, favouriteChoice(plainpalaisFavourite))
    await expectTheStopBoardOf(page, plainpalaisFavourite)
    await expect.poll(() => keptFavouriteBoardStop(page)).toBe(plainpalaisFavourite.id)
    await goHomeThroughTheHouse(page)
    await startEditing(page)
    await removeControl(page, 'Plainpalais').tap()
    await undoControl(page, 'Plainpalais').tap()
    await expect(favouriteNames(page)).toHaveText(['Plainpalais', 'village'])
    await expect.poll(() => storedReopenChoice(page)).toBe(plainpalaisFavourite.id)
    expect(await keptFavouriteBoardStop(page)).toBeUndefined()

    const reopened = await relaunchOffline(page, minute)

    await expect(stopTitle(reopened)).toHaveText('Plainpalais')
    await expect(cardTitle(reopened)).toHaveText(t('state.offline.title'))
  })

  test('a favourite opened offline without an answer leaves the reopen board where it was', async ({ page }) => {
    await openTheMorningBoard(page)
    await expect.poll(() => storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
    const offline = await relaunchOffline(page, minute)
    await goHomeThroughTheHouse(offline)
    await favouriteOpen(offline, vernierFavourite).tap()
    await expect(cardTitle(offline)).toHaveText(t('state.offline.title'))

    const reopened = await relaunchOnline(offline)

    await expectTheNearbyBoard(reopened)
  })

  test('a stop marked while its board shows an answer becomes the reopen board at once, its answer kept', async ({
    page,
  }) => {
    await openWithFavourites(page, [])
    await expectTheNearbyBoard(page)
    await searchFromTheNearbyHeader(page, 'plainp')
    await searchResults(page).first().tap()
    await expectTheStopBoardOf(page, plainpalaisFavourite)

    await favouriteToggle(stopHeader(page), 'Plainpalais').tap()

    await expect.poll(() => keptFavouriteBoardStop(page)).toBe(plainpalaisFavourite.id)
    const reopened = await relaunchOffline(page, 2 * minute)
    await expectTheStopBoardOf(reopened, plainpalaisFavourite)
    await expect(failureBanner(reopened)).toHaveText(t('board.banner.offline', { age: minutesAgo(2) }))
  })

  for (const state of [NoAnswerOnScreen.Offline, NoAnswerOnScreen.Failure]) {
    test(`a stop marked while its board shows ${noAnswerName(state)} becomes a favourite, not the reopen board, until its board answers`, async ({
      page,
    }) => {
      await seedClientStore(page, storeOf([]))
      await serveTheMorning(page)
      await showTheStopBoardWithoutAnAnswer(page, state)
      await page.goto('/')
      await expectTheNearbyBoard(page)
      await searchFromTheNearbyHeader(page, 'plainp')
      await searchResults(page).first().tap()
      await expect(cardTitle(page)).toHaveText(noAnswerTitle(state))

      await favouriteToggle(stopHeader(page), 'Plainpalais').tap()

      await expect.poll(() => storedFavouriteStops(page)).toEqual([plainpalaisFavourite])
      expect(await storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
      const reopened = await relaunchOnline(page)
      await expectTheNearbyBoard(reopened)

      await goHomeThroughTheHouse(reopened)
      await favouriteOpen(reopened, plainpalaisFavourite).tap()
      await expectTheStopBoardOf(reopened, plainpalaisFavourite)
      await expect.poll(() => storedReopenChoice(reopened)).toBe(plainpalaisFavourite.id)
    })
  }

  test("a reload on a favourite's stop board while the reopen board is the nearby board keeps the stop board", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await expect.poll(() => storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
    await failStopBoardRequestsWithStatus(page, serverFailure)
    await goHomeThroughTheHouse(page)
    await favouriteOpen(page, plainpalaisFavourite).tap()
    await expect(cardTitle(page)).toHaveText(t('state.serverError.title'))

    await page.reload()

    await expect(stopTitle(page)).toHaveText('Plainpalais')
    await expect(cardTitle(page)).toHaveText(t('state.serverError.title'))
    await expect(nearbyHeader(page)).toHaveCount(0)
    expect(await storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
  })
})
