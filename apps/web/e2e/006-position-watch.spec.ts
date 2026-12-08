import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { cardTitle, headerSearch, rows, searchField, searchResults, waitForFrames } from './announcements.ts'
import { expect, isStopSearch, type NearbyRequest, stopSearchOf, test } from './api-fixtures.ts'
import { feedPositions, refuseThePosition, tellPosition, watchesRunning } from './fed-positions.ts'
import { countGeolocationCalls, geolocationCalls, runningWatches } from './geolocation-calls.ts'
import { menuEntry, openTheMenu, stopHeader } from './header.ts'
import { lineHeading, meyrin, openTheCornavinBelAirBoard, tapOutsideTheRowControls } from './line-screen.ts'
import {
  belAirId,
  boxOf,
  centreOf,
  dragTheMap,
  expectTheMapDrawn,
  letTheListSettle,
  mapCanvas,
  mapTestTimeoutMilliseconds,
  openTheBoardWithTheMap,
  riderDot,
  stopMarkers,
} from './map.ts'
import { pill, riderPosition, showThePage } from './place.ts'
import {
  expectTheBoardAround,
  maison,
  openWithPlaces,
  placeOpen,
  plainpalais,
  quietStrip,
  savePositionShortcut,
  storedPlaces,
} from './saved-places.ts'
import {
  expectTheNearbyBoard,
  favouriteOpens,
  morningFavourites,
  openFavouritesFromTheMenu,
  openStartFromTheMenu,
  openWithFavourites,
} from './start.ts'

const twoHundredMetresNorth = { latitude: 46.2065, longitude: riderPosition.longitude }
const closeToTheRider = { latitude: 46.2049, longitude: riderPosition.longitude }
const returnWaitMilliseconds = 2000

async function openTheNearbyBoard(page: Page): Promise<NearbyRequest[]> {
  await countGeolocationCalls(page)
  const { nearbyRequests } = await openWithPlaces(page, [plainpalais, maison])
  await expectTheNearbyBoard(page)
  await expect.poll(() => runningWatches(page)).toBe(1)

  return nearbyRequests
}

async function openFromTheMenu(page: Page, entry: string): Promise<void> {
  await openTheMenu(page)
  await menuEntry(page, entry).tap()
  await expect(page.getByRole('heading', { level: 1, name: entry, exact: true })).toBeVisible()
}

test.describe('006 the position is looked for only where it is used (FR-031, SC-008)', () => {
  for (const entry of [t('help.title'), t('about.title'), t('settings.title')]) {
    test(`no watch runs on ${entry}, and one runs again on the board`, async ({ page }) => {
      await openTheNearbyBoard(page)
      await openFromTheMenu(page, entry)
      await expect.poll(() => runningWatches(page)).toBe(0)

      const calls = await geolocationCalls(page)
      await page.clock.fastForward('02:10')
      expect(await geolocationCalls(page)).toBe(calls)

      await page.goBack()
      await expectTheNearbyBoard(page)
      await expect.poll(() => runningWatches(page)).toBe(1)
    })
  }

  test("no watch runs on Page d'accueil, Favoris, a stop's board or a place's board", async ({ page }) => {
    await openTheNearbyBoard(page)
    await openStartFromTheMenu(page)
    await expect.poll(() => runningWatches(page)).toBe(0)

    await favouriteOpens(page).first().tap()
    await expect(stopHeader(page)).toBeVisible()
    expect(await runningWatches(page)).toBe(0)

    await page.goBack()
    await placeOpen(page, maison).tap()
    await expectTheBoardAround(page, 'Maison')
    await expect(rows(page).first()).toBeVisible()
    expect(await runningWatches(page)).toBe(0)

    await openFavouritesFromTheMenu(page)
    expect(await runningWatches(page)).toBe(0)
  })

  test('the search and the line screen opened from the board keep the same watch', async ({ page }) => {
    await countGeolocationCalls(page)
    await openTheCornavinBelAirBoard(page)
    await expect.poll(() => runningWatches(page)).toBe(1)
    const calls = await geolocationCalls(page)
    await headerSearch(page).tap()
    await expect(searchField(page)).toBeVisible()
    expect(await runningWatches(page)).toBe(1)

    await page.goBack()
    await expectTheNearbyBoard(page)
    await tapOutsideTheRowControls(rows(page).first())
    await expect(lineHeading(page, meyrin.destination)).toBeVisible()
    expect(await runningWatches(page)).toBe(1)
    expect(await geolocationCalls(page)).toBe(calls)
  })

  test('a hidden page pauses the watch, and the page shown again resumes it', async ({ page }) => {
    await openTheNearbyBoard(page)
    await showThePage(page, false)
    expect(await runningWatches(page)).toBe(0)

    await showThePage(page, true)
    expect(await runningWatches(page)).toBe(1)
  })

  for (const { absence, leave, comeBack } of [
    {
      absence: 'Aide',
      leave: async (page: Page) => {
        await openFromTheMenu(page, t('help.title'))
        await expect.poll(() => runningWatches(page)).toBe(0)
      },
      comeBack: async (page: Page) => {
        await page.goBack()
      },
    },
    {
      absence: 'the background',
      leave: (page: Page) => showThePage(page, false),
      comeBack: (page: Page) => showThePage(page, true),
    },
  ]) {
    test(`back from ${absence} after a move of 200 m, exactly one request leaves, at the new point`, async ({
      page,
      context,
    }) => {
      const requests = await openTheNearbyBoard(page)
      await leave(page)
      const asked = requests.length
      await context.setGeolocation({ ...twoHundredMetresNorth, accuracy: 10 })
      await comeBack(page)
      await expectTheNearbyBoard(page)

      await expect.poll(() => requests.length).toBe(asked + 1)
      await page.waitForTimeout(returnWaitMilliseconds + 500)
      expect(requests.slice(asked).map(({ latitude, longitude }) => ({ latitude, longitude }))).toEqual([
        twoHundredMetresNorth,
      ])
    })

    test(`back from ${absence} without a move, the board is shown at once and asked for once`, async ({ page }) => {
      const requests = await openTheNearbyBoard(page)
      await leave(page)
      const asked = requests.length
      await comeBack(page)
      await expect(rows(page).first()).toBeVisible({ timeout: 1000 })

      await expect.poll(() => requests.length).toBe(asked + 1)
      await page.waitForTimeout(returnWaitMilliseconds + 500)
      expect(requests).toHaveLength(asked + 1)
    })
  }
})

async function dotDistanceFromTheCentre(page: Page): Promise<number> {
  const dot = centreOf(await boxOf(riderDot(page)))
  const canvas = centreOf(await boxOf(mapCanvas(page)))

  return Math.hypot(dot.x - canvas.x, dot.y - canvas.y)
}

test.describe('006 the first position of a return reaches the map, the search and the saved position (FR-031)', () => {
  test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

  test('the map shown again after Aide opens on the last position, then follows the new ones', async ({ page }) => {
    await feedPositions(page, riderPosition)
    await openTheBoardWithTheMap(page, { shown: true })
    await openFromTheMenu(page, t('help.title'))
    await page.goBack()
    await expectTheMapDrawn(page)
    await expect.poll(() => dotDistanceFromTheCentre(page)).toBeLessThan(2)

    await tellPosition(page, twoHundredMetresNorth)
    await waitForFrames(page)
    await expect.poll(() => dotDistanceFromTheCentre(page)).toBeLessThan(2)
    await expect(pill(page)).toHaveCount(0)

    const squares = stopMarkers(page, belAirId).first()
    const before = centreOf(await boxOf(squares))
    await tellPosition(page, riderPosition)
    await expect.poll(async () => centreOf(await boxOf(squares)).y - before.y).toBeLessThan(-50)
    expect(await dotDistanceFromTheCentre(page)).toBeLessThan(2)
  })

  test('a move the app knew before Aide, with no newer position on the return: the one request leaves at the new point (D79)', async ({
    page,
  }) => {
    await feedPositions(page, riderPosition)
    const { nearbyRequests } = await openWithPlaces(page, [plainpalais, maison])
    await expectTheNearbyBoard(page)
    const asked = nearbyRequests.length
    await tellPosition(page, twoHundredMetresNorth)
    await openFromTheMenu(page, t('help.title'))
    expect(nearbyRequests).toHaveLength(asked)
    await page.goBack()
    await expectTheNearbyBoard(page)

    await expect.poll(() => nearbyRequests.length).toBe(asked + 1)
    await page.waitForTimeout(returnWaitMilliseconds)
    expect(nearbyRequests.slice(asked).map(({ latitude }) => latitude)).toEqual([twoHundredMetresNorth.latitude])
  })

  test('back from the search within the minute, after a move of more than 50 m: the one request leaves at the new point (D80)', async ({
    page,
  }) => {
    await feedPositions(page, riderPosition)
    const { nearbyRequests } = await openWithPlaces(page, [plainpalais, maison])
    await expectTheNearbyBoard(page)
    await tellPosition(page, closeToTheRider)
    await headerSearch(page).tap()
    await expect(searchField(page)).toBeVisible()
    const asked = nearbyRequests.length
    await tellPosition(page, twoHundredMetresNorth)
    await waitForFrames(page)
    expect(nearbyRequests).toHaveLength(asked)
    await page.goBack()
    await expectTheNearbyBoard(page)

    await expect.poll(() => nearbyRequests.length).toBe(asked + 1)
    await page.clock.fastForward(50_000)
    await waitForFrames(page)
    expect(nearbyRequests.slice(asked).map(({ latitude }) => latitude)).toEqual([twoHundredMetresNorth.latitude])
  })

  test('a map moved by hand before the new position stays where it was put', async ({ page }) => {
    await feedPositions(page, riderPosition)
    await openTheBoardWithTheMap(page, { shown: true })
    await openFromTheMenu(page, t('help.title'))
    await page.goBack()
    await expectTheMapDrawn(page)
    await letTheListSettle(page)
    await dragTheMap(page, 80, 0)
    await expect.poll(() => dotDistanceFromTheCentre(page)).toBeGreaterThan(50)

    await tellPosition(page, closeToTheRider)
    await waitForFrames(page)
    expect(await dotDistanceFromTheCentre(page)).toBeGreaterThan(50)
  })

  test("back on the search from a stop's board, the stops are asked again from the new position", async ({ page }) => {
    const positions: unknown[] = []
    page.on('request', (request) => {
      if (isStopSearch(request)) {
        positions.push(stopSearchOf(request)?.position)
      }
    })
    await feedPositions(page, riderPosition)
    await openWithFavourites(page, morningFavourites)
    await expectTheNearbyBoard(page)
    await headerSearch(page).tap()
    await searchField(page).fill('vernier')
    await searchResults(page).first().tap()
    await expect(stopHeader(page)).toBeVisible()
    expect(positions.at(-1)).toEqual(riderPosition)

    await page.goBack()
    await expect(searchResults(page).first()).toBeVisible()
    await tellPosition(page, twoHundredMetresNorth)
    await expect.poll(() => positions.at(-1)).toEqual(twoHundredMetresNorth)
    await expect(searchResults(page).first()).toBeVisible()
  })

  test('« Enregistrer ma position actuelle » tapped on the return saves the new position', async ({ page }) => {
    await feedPositions(page, riderPosition)
    await openWithPlaces(page, [])
    await expectTheNearbyBoard(page)
    await openFromTheMenu(page, t('help.title'))
    await page.goBack()
    await savePositionShortcut(page).tap()
    await expect(savePositionShortcut(page)).toHaveAttribute('aria-busy', 'true')
    await tellPosition(page, twoHundredMetresNorth)

    await expect(quietStrip(page)).toBeVisible()
    expect(await storedPlaces(page)).toMatchObject([twoHundredMetresNorth])
  })

  test('a position refused on the return is said, the held save saves nothing, and nothing is asked any more', async ({
    page,
  }) => {
    await feedPositions(page, riderPosition)
    const { nearbyRequests } = await openWithPlaces(page, [])
    await expectTheNearbyBoard(page)
    await openFromTheMenu(page, t('help.title'))
    await page.goBack()
    await savePositionShortcut(page).tap()
    await refuseThePosition(page)

    await expect(cardTitle(page)).toHaveText(t('state.locationDenied.title'))
    await expect(savePositionShortcut(page)).toHaveCount(0)
    const asked = nearbyRequests.length
    await page.clock.fastForward(3 * 60_000)
    await waitForFrames(page)
    expect(nearbyRequests).toHaveLength(asked)
    expect(await storedPlaces(page)).toEqual([])
    expect(await watchesRunning(page)).toBe(0)

    await page.getByRole('button', { name: t('state.action.retry'), exact: true }).tap()
    await tellPosition(page, twoHundredMetresNorth)
    await expect.poll(() => nearbyRequests.at(-1)).toMatchObject(twoHundredMetresNorth)
    await expect(rows(page).first()).toBeVisible()
    await expect(cardTitle(page)).toHaveCount(0)
  })
})
