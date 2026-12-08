import {
  type ClientStore,
  defaultClientStore,
  favouriteOf,
  StartChoiceKind,
  TransportMode,
} from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { accessToken, expect, openActivated, test } from './api-fixtures.ts'
import { relaunch, seedClientStore } from './store.ts'

const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', latitude: 46.2047, longitude: 6.143, modes: ['Tram'] }
const launchMarks = ['nearby-departures:start', 'nearby-departures:last-board', 'nearby-departures:fresh-board']

function boardOfNow() {
  const now = Date.now()
  return {
    generatedAt: new Date(now).toISOString(),
    stops: [{ ...belAir, distanceMeters: 12, walkingDistanceMeters: 20 }],
    departures: [
      {
        stopId: 'ch:1:sloid:87387',
        lineId: 'ojp:91014:_x0020_',
        directionId: 'H',
        lineCode: '14',
        mode: 'Tram',
        destination: 'P+R Bernex',
        destinationId: 'ch:1:sloid:93085',
        timetabledAt: new Date(now + 4 * 60_000).toISOString(),
        cancelled: false,
        extraTrip: false,
        tripId: 'tram-14',
        situationIds: [],
      },
    ],
    hiddenModes: [],
  }
}

function stopBoardOfNow() {
  return { ...boardOfNow(), stops: [belAir] }
}

const belAirReopenStore: ClientStore = {
  ...defaultClientStore(),
  accessToken,
  favourites: [favouriteOf({ id: belAir.id, name: belAir.name, modes: [TransportMode.Tram] })],
  startChoice: { kind: StartChoiceKind.Favourite, stopId: belAir.id },
}

async function serveTheNearbyBoardOfNow(page: Page): Promise<void> {
  await page.route('**/v1/nearby', (route) => route.fulfill({ json: boardOfNow() }))
}

async function serveTheBelAirBoardOfNow(page: Page): Promise<void> {
  await page.route('**/v1/stops/*/departures*', (route) => route.fulfill({ json: stopBoardOfNow() }))
}

async function marksOf(page: Page): Promise<string[]> {
  return page.evaluate(() => performance.getEntriesByType('mark').map(({ name }) => name))
}

function departuresList(page: Page) {
  return page.getByRole('list', { name: t('board.departures') })
}

test.describe('Timing marks (T105, research R14)', () => {
  test('marks the start, the last board kept and the fresh board, in that order, after a reopen', async ({ page }) => {
    await serveTheNearbyBoardOfNow(page)
    await openActivated(page)
    await expect(departuresList(page)).toBeVisible()
    await page.reload()
    await expect(departuresList(page)).toBeVisible()

    await expect.poll(() => marksOf(page)).toEqual(launchMarks)
  })

  test('marks the start, the kept nearby board and the fresh board, in that order, after a relaunch (002: the first store load)', async ({
    page,
  }) => {
    await serveTheNearbyBoardOfNow(page)
    await openActivated(page)
    await expect(departuresList(page)).toBeVisible()

    const reopened = await relaunch(page, serveTheNearbyBoardOfNow)

    await expect(departuresList(reopened)).toBeVisible()
    await expect.poll(() => marksOf(reopened)).toEqual(launchMarks)
  })

  test("marks the start, the kept favourite board and the fresh board, in that order, after a reopen on a favourite's board (SC-001, research R7)", async ({
    page,
  }) => {
    await seedClientStore(page, belAirReopenStore)
    await serveTheBelAirBoardOfNow(page)
    await page.goto('/')
    await expect(page.locator('header.stop-header').getByRole('heading', { level: 1 })).toHaveText('Bel-Air')
    await expect(departuresList(page)).toBeVisible()

    const reopened = await relaunch(page, serveTheBelAirBoardOfNow)

    await expect(departuresList(reopened)).toBeVisible()
    await expect.poll(() => marksOf(reopened)).toEqual(launchMarks)
  })
})
