import { StartChoiceKind } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import type { Page } from '@playwright/test'
import { expect, type NearbyRequest, test } from './api-fixtures.ts'
import { cardTitle, rows } from './announcements.ts'
import { countGeolocationCalls, geolocationCalls } from './geolocation-calls.ts'
import { failureBanner, nearbyHeaderHouse } from './header.ts'
import { backToMyPosition, placeBand, placeName } from './place.ts'
import {
  bureau,
  expectTheBoardAround,
  maison,
  openWithPlaces,
  placeOpen,
  plainpalais,
  pointOfMaison,
  quoted,
  serveThePlaces,
  storeWith,
} from './saved-places.ts'
import {
  expectTheNearbyBoard,
  favouritesHeading,
  goHomeThroughTheHouse,
  openFavouritesFromTheMenu,
  relaunchOffline,
  removeControl,
  startEditing,
  startHeading,
  storedReopenChoice,
} from './start.ts'
import { minute, minutesAgo } from './start-scenarios.ts'
import { readStoredClientStore, relaunch, seedClientStore } from './store.ts'

const reopenMaison = { kind: StartChoiceKind.Place, placeId: maison.id } as const

async function openMaisonFromStart(page: Page): Promise<void> {
  await goHomeThroughTheHouse(page)
  await placeOpen(page, maison).tap()
  await expectTheBoardAround(page, 'Maison')
  await expect(rows(page).first()).toBeVisible()
}

test.describe('003 US3 the reopen place (FR-013a, FR-015, AS-3.8, back navigation edge case)', () => {
  test('AS-3.8: the board of a saved place that answered last is where the app opens again, with zero taps and no position asked', async ({
    page,
  }) => {
    await openWithPlaces(page, [plainpalais, maison])
    await openMaisonFromStart(page)
    await expect.poll(() => storedReopenChoice(page)).toBe(maison.id)
    const { startChoice } = await readStoredClientStore(page)
    expect(JSON.stringify(startChoice)).not.toMatch(/distanceMeters|walkingDistanceMeters/)

    let nearbyRequests: NearbyRequest[] = []
    const reopened = await relaunch(page, async (fresh) => {
      await countGeolocationCalls(fresh)
      nearbyRequests = (await serveThePlaces(fresh)).nearbyRequests
    })

    await expectTheBoardAround(reopened, 'Maison')
    await expect(placeName(reopened)).toBeFocused()
    await expect(rows(reopened).first()).toBeVisible()
    expect(nearbyRequests[0]).toMatchObject(pointOfMaison)
    expect(await geolocationCalls(reopened)).toBe(0)

    await goHomeThroughTheHouse(reopened)
    await expect(placeOpen(reopened, maison)).toBeFocused()
    expect(await geolocationCalls(reopened)).toBe(0)
  })

  test('AS-3.8: offline, the app opens on the board of the reopen place as last kept, with its age and the offline banner', async ({
    page,
  }) => {
    await openWithPlaces(page, [maison])
    await openMaisonFromStart(page)
    await expect.poll(() => storedReopenChoice(page)).toBe(maison.id)

    const reopened = await relaunchOffline(page, 3 * minute)

    await expectTheBoardAround(reopened, 'Maison')
    await expect(rows(reopened).first()).toBeVisible()
    await expect(failureBanner(reopened)).toHaveText(t('board.banner.offline', { age: minutesAgo(3) }))
    await expect(reopened.locator('.walk-gate')).toHaveCount(0)
  })

  test('AS-3.8: once the reopen place is removed from the list, the app opens on the nearby board', async ({
    page,
  }) => {
    await openWithPlaces(page, [plainpalais, maison])
    await openMaisonFromStart(page)
    await expect.poll(() => storedReopenChoice(page)).toBe(maison.id)
    await goHomeThroughTheHouse(page)
    await startEditing(page)
    await removeControl(page, quoted('Maison')).tap()

    const reopened = await relaunch(page, async (fresh) => {
      await serveThePlaces(fresh)
    })

    await expectTheNearbyBoard(reopened)
    await expect(placeBand(reopened)).toHaveCount(0)
  })

  test('FR-015: a saved place that is not the reopen place, opened offline, shows the offline state and no board of another area', async ({
    page,
  }) => {
    await openWithPlaces(page, [maison, bureau])
    await openMaisonFromStart(page)
    await expect.poll(() => storedReopenChoice(page)).toBe(maison.id)

    const reopened = await relaunchOffline(page, minute)
    await expectTheBoardAround(reopened, 'Maison')
    await goHomeThroughTheHouse(reopened)
    await placeOpen(reopened, bureau).tap()

    await expectTheBoardAround(reopened, 'Travail')
    await expect(cardTitle(reopened)).toHaveText(t('state.offline.title'))
    await expect(rows(reopened)).toHaveCount(0)
  })

  test('the back history: Start lies under a place opened at launch or from Start, Favoris under one opened from Favoris, and the house leads to Start', async ({
    page,
  }) => {
    await seedClientStore(page, storeWith([plainpalais, maison], reopenMaison))
    await serveThePlaces(page)
    await page.goto('/')
    await expectTheBoardAround(page, 'Maison')

    await page.goBack()
    await expect(startHeading(page)).toBeVisible()
    await expect(placeOpen(page, maison)).toBeFocused()

    await placeOpen(page, maison).tap()
    await expectTheBoardAround(page, 'Maison')
    await openFavouritesFromTheMenu(page)
    await placeOpen(page, maison).tap()
    await expectTheBoardAround(page, 'Maison')

    await page.goBack()
    await expect(favouritesHeading(page)).toBeVisible()
    await expect(placeOpen(page, maison)).toBeFocused()

    await placeOpen(page, maison).tap()
    await expectTheBoardAround(page, 'Maison')
    await page.locator('header.board-header button.home-lead').tap()
    await expect(startHeading(page)).toBeFocused()
  })

  test("« Ma position » leaves the saved place for good: the board is the rider's, and a reload stays there", async ({
    page,
  }) => {
    const { nearbyRequests } = await openWithPlaces(page, [maison], reopenMaison)
    await expectTheBoardAround(page, 'Maison')
    await expect(rows(page).first()).toBeVisible()

    await backToMyPosition(page).tap()

    await expect(placeBand(page)).toHaveCount(0)
    await expect(nearbyHeaderHouse(page)).toBeVisible()
    await expect.poll(() => nearbyRequests.at(-1)?.latitude).toBe(46.2047)
    await expect.poll(() => storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)

    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    await expect(placeBand(page)).toHaveCount(0)
  })
})
