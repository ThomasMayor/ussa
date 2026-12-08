import type { Page, Request } from '@playwright/test'
import { z } from 'zod'
import { clientStoreKey } from '../src/platform/device-store.ts'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { rows, serveFreshBoard, waitForFrames } from './announcements.ts'
import {
  expectTheEndAboveTheControl,
  expectTheMapDrawn,
  mapCanvas,
  mapControl,
  mapEntryPattern,
  mapPanel,
  belAirId,
  mapRequestPattern,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
  riderDot,
  showTheMap,
  timingMarks,
} from './map.ts'
import { serveMap } from './map-fixtures.ts'
import { storeOf } from './start.ts'
import { readStoredClientStore, relaunch, seedClientStore, storedText } from './store.ts'
import { applyTextSize, screenWidthPixels } from './text-size.ts'

const shortScreenPixels = 560

function requestsOf(page: Page): Request[] {
  const requests: Request[] = []
  page.on('request', (request) => requests.push(request))

  return requests
}

function mapRequestsOf(requests: readonly Request[]): string[] {
  return requests.map((request) => request.url()).filter((url) => mapRequestPattern.test(url))
}

async function failEveryMapPiece(page: Page): Promise<void> {
  await page.route('**/v1/map/tiles/**', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'MapUnavailable', message: 'The map is unavailable' } },
      headers: { 'cache-control': 'no-store' },
    }),
  )
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('003 US1 the map never delays the board (FR-002, FR-003, FR-009, AS-1.5, AS-1.6, SC-001, SC-002, SC-004)', () => {
  test('AS-1.6: with the map hidden, opening and using the board downloads nothing of the map', async ({ page }) => {
    const requests = requestsOf(page)
    await openTheBoardWithTheMap(page, { shown: false })

    await page.getByRole('button', { name: t('board.view.byStop'), exact: true }).tap()
    await page.getByRole('button', { name: t('board.view.byLine'), exact: true }).tap()
    await page.getByTestId('board-scroller').evaluate((element) => {
      element.scrollTop = 300
    })
    await page.clock.fastForward('01:10')
    await expect(rows(page).first()).toBeVisible()

    expect(mapRequestsOf(requests)).toEqual([])
    await expect(mapControl(page)).toBeVisible()
  })

  test('AS-1.5: the shown map is kept, and at the next open nothing of the map is asked before the board has answered', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: false })
    await showTheMap(page)
    expect((await readStoredClientStore(page)).mapShown).toBe(true)

    const boardAnswered = 'the board answered'
    const seen: string[] = []
    const reopened = await relaunch(page, async (fresh) => {
      fresh.on('request', (request) => seen.push(request.url()))
      fresh.on('response', (response) => {
        if (response.url().endsWith('/v1/nearby')) {
          seen.push(boardAnswered)
        }
      })
      await serveFreshBoard(fresh, NearbyFixture.CornavinBelAir)
      await serveMap(fresh)
    })
    await expect(rows(reopened).first()).toBeVisible()
    await expectTheMapDrawn(reopened)

    const answered = seen.indexOf(boardAnswered)
    expect(answered).toBeGreaterThanOrEqual(0)
    expect(seen.slice(0, answered).filter((url) => mapRequestPattern.test(url))).toEqual([])
    expect(seen.slice(answered).filter((url) => mapRequestPattern.test(url)).length).toBeGreaterThan(0)
  })

  test('SC-001: with the map left shown, the board is marked as shown before the map is marked as drawn', async ({
    page,
  }) => {
    const now = Date.now()
    await page.route('**/v1/nearby', (route) =>
      route.fulfill({
        json: {
          generatedAt: new Date(now).toISOString(),
          stops: [
            {
              id: belAirId,
              name: 'Genève, Bel-Air',
              latitude: 46.2047,
              longitude: 6.143,
              modes: ['Tram'],
              distanceMeters: 12,
              walkingDistanceMeters: 20,
            },
          ],
          departures: [
            {
              stopId: belAirId,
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
        },
      }),
    )
    await serveMap(page)
    await seedClientStore(page, { ...storeOf([]), mapShown: true })
    await openActivated(page)
    await expectTheMapDrawn(page)

    await expect.poll(async () => (await timingMarks(page)).map(({ name }) => name)).toContain('nearby-departures:map')
    const marks = await timingMarks(page)
    const startOf = (name: string) => marks.find((mark) => mark.name === name)?.startTime
    expect(startOf('nearby-departures:start')).toBeDefined()
    expect(startOf('nearby-departures:fresh-board')).toBeDefined()
    expect(startOf('nearby-departures:map') ?? 0).toBeGreaterThan(
      startOf('nearby-departures:fresh-board') ?? Number.POSITIVE_INFINITY,
    )
  })

  test('AS-1.5: the hidden map stays hidden at the next open, and nothing else about the map is kept (FR-002)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await mapControl(page).tap()
    await expect(mapPanel(page)).toHaveCount(0)
    const storedKeys = Object.keys(z.record(z.string(), z.unknown()).parse(JSON.parse((await storedText(page)) ?? '')))
    const everyStorageKey = await page.evaluate(() =>
      Array.from({ length: window.localStorage.length }, (_, at) => window.localStorage.key(at) ?? ''),
    )

    expect((await readStoredClientStore(page)).mapShown).toBe(false)
    expect(everyStorageKey).toEqual([clientStoreKey])
    expect(storedKeys).toContain('mapShown')
    expect(storedKeys.filter((key) => /zoom|cent(re|er)|bounds|^map(?!Shown$)/i.test(key))).toEqual([])

    const requests: Request[] = []
    const reopened = await relaunch(page, async (fresh) => {
      fresh.on('request', (request) => requests.push(request))
      await serveFreshBoard(fresh, NearbyFixture.CornavinBelAir)
      await serveMap(fresh)
    })
    await expect(rows(reopened).first()).toBeVisible()
    await expect(mapControl(reopened)).toBeVisible()
    await expect(mapPanel(reopened)).toHaveCount(0)
    expect(mapRequestsOf(requests)).toEqual([])
  })

  test('every request of the map goes to our server, the pieces with the access token and kept nowhere (FR-009, SC-004)', async ({
    page,
    baseURL,
  }) => {
    const requests = requestsOf(page)
    const { requests: served } = await openTheBoardWithTheMap(page, { shown: true })
    await expect(markers(page, 'platform').first()).toBeVisible()
    const origin = new URL(baseURL ?? '').origin
    const pieces = requests.filter((request) => request.url().includes('/v1/map/tiles/'))
    const stops = requests.filter((request) => request.url().endsWith('/v1/map-stops'))

    expect(requests.map((request) => new URL(request.url()).origin).filter((each) => each !== origin)).toEqual([])
    expect(pieces.length).toBeGreaterThan(0)
    for (const piece of pieces) {
      expect(await piece.headerValue('authorization')).toMatch(/^Bearer /)
      expect(piece.method()).toBe('GET')
    }

    expect(stops).toHaveLength(1)
    expect(Object.keys(z.record(z.string(), z.number()).parse(stops[0]?.postDataJSON())).sort()).toEqual([
      'east',
      'north',
      'south',
      'west',
    ])
    expect(served.stopBoxes).toHaveLength(1)
    expect(await page.evaluate(() => caches.keys())).toEqual([])
  })
})

test.describe('003 US1 a map that fails leaves the board alone (SC-008, rules 6, 45 and 48, edge case "The map cannot load")', () => {
  test('missing pieces keep the panel, the dot and the stops; a chip says so only after the first silent retry failed, and no piece is named in the console (FR-009)', async ({
    page,
  }) => {
    const written: string[] = []
    page.on('console', (message) => written.push(message.text()))
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveMap(page)
    await failEveryMapPiece(page)
    await seedClientStore(page, { ...storeOf([]), mapShown: true })
    await openActivated(page)
    await expectTheMapDrawn(page)
    const boardRows = await rows(page).count()

    await expect(riderDot(page)).toBeVisible()
    await expect(markers(page, 'platform').first()).toBeVisible()
    await expect(page.getByText(t('map.incomplete'))).toHaveCount(0)

    await page.clock.fastForward(3500)

    await expect(page.getByText(t('map.incomplete'))).toBeVisible()
    await expect(mapPanel(page)).toHaveClass(/map-panel/)
    await expect(page.locator('.map-strip')).toHaveCount(0)
    expect(await rows(page).count()).toBe(boardRows)
    expect(written.filter((text) => text.includes('/v1/map/'))).toEqual([])

    await page.unroute('**/v1/map/tiles/**')
    await serveMap(page)
    await page.getByText(t('map.incomplete')).tap()
    await expect(page.getByText(t('map.incomplete'))).toHaveCount(0)
  })

  test('says that the stops are unavailable on the map when their request fails, the map staying', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveMap(page)
    await page.route('**/v1/map-stops', (route) =>
      route.fulfill({ status: 503, json: { error: { code: 'StopIndexUnavailable', message: 'Loading' } } }),
    )
    await seedClientStore(page, { ...storeOf([]), mapShown: true })
    await openActivated(page)
    await expectTheMapDrawn(page)

    await expect(page.getByText(t('map.stopsUnavailable'))).toBeVisible()
    await expect(markers(page, 'platform')).toHaveCount(0)
    await expect(riderDot(page)).toBeVisible()
  })

  test('says in a strip that the map is unavailable when its code cannot be had, and draws it on « Réessayer »', async ({
    page,
  }) => {
    await page.route(mapEntryPattern, (route) => route.abort('failed'))
    await openTheBoardWithTheMap(page, { shown: true, awaitsTheDrawing: false })
    const boardRows = await rows(page).count()

    await expect(page.locator('.map-strip')).toContainText(t('map.unavailable'))
    await expect(mapCanvas(page)).toHaveCount(0)
    expect(await rows(page).count()).toBe(boardRows)

    await page.unroute(mapEntryPattern)
    await page.locator('.map-strip-retry').tap()

    await expectTheMapDrawn(page)
    await expect(page.locator('.map-strip')).toHaveCount(0)
  })

  test('says that the phone cannot draw the map, downloads nothing of it, and the board works', async ({ page }) => {
    await page.addInitScript(() => {
      const twoDimensions = Reflect.get(HTMLCanvasElement.prototype, 'getContext')
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        configurable: true,
        value(this: HTMLCanvasElement, kind: string): unknown {
          return kind === 'webgl2' ? null : Reflect.apply(twoDimensions, this, [kind])
        },
      })
    })
    const requests = requestsOf(page)
    await openTheBoardWithTheMap(page, { shown: true, awaitsTheDrawing: false })

    await expect(page.locator('.map-strip')).toContainText(t('map.unsupported'))
    await expect(page.locator('.map-strip-retry')).toHaveCount(0)
    expect(mapRequestsOf(requests)).toEqual([])
    await expect(rows(page).first()).toBeVisible()
  })

  test('says that the map does not cover a position outside its area, and asks for nothing there (FR-007)', async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ latitude: 52.52, longitude: 13.405 })
    const requests = requestsOf(page)
    await openTheBoardWithTheMap(page, { shown: true, awaitsTheDrawing: false })

    await expect(page.locator('.map-strip')).toContainText(t('map.outsideArea'))
    expect(mapRequestsOf(requests)).toEqual([])
    await expect(rows(page).first()).toBeVisible()
  })

  test('the control is on a state card too, and the map opens without a dot when the position is denied (FR-001, FR-007)', async ({
    page,
    context,
  }) => {
    await context.clearPermissions()
    await context.grantPermissions([])
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveMap(page)
    await seedClientStore(page, storeOf([]))
    await page.addInitScript(() => {
      Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
        configurable: true,
        value: (_done: PositionCallback, failed?: PositionErrorCallback) => {
          failed?.({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
        },
      })
      Object.defineProperty(navigator.geolocation, 'watchPosition', { configurable: true, value: () => 1 })
    })
    await openActivated(page)
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
    await expect(mapControl(page)).toBeVisible()

    await showTheMap(page)

    await expect(markers(page, 'rider')).toHaveCount(0)
    await expect(page.locator('.map-return')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()

    await applyTextSize(page, 200)
    await page.setViewportSize({ width: screenWidthPixels, height: shortScreenPixels })
    await waitForFrames(page)
    await expectTheEndAboveTheControl(page, page.locator('.state-message'))
  })
})
