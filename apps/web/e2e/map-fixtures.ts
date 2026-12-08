import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ApiErrorCode,
  type MapBox,
  type MapStop,
  mapStopsRequestSchema,
  type MapStopsResponse,
  mapStopsResponseSchema,
  tileTouchesCoveredArea,
} from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { findMapStops } from '../../server/src/stop-index/map-stops.ts'

export enum MapStopsFixture {
  BelAir = 'map-stops.bel-air.json',
  Cornavin = 'map-stops.cornavin.json',
}

export interface MapRequests {
  stopBoxes: MapBox[]
  tiles: string[]
}

const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const tilesDirectory = join(fixturesDirectory, 'map-tiles')
const tilePath = /\/v1\/map\/tiles\/(\d+)\/(\d+)\/(\d+)$/
const invalidRequestStatus = 400
const notFoundStatus = 404
const unavailableStatus = 503
const noStore = { 'cache-control': 'no-store' }

export async function mapStopsOf(fixture: MapStopsFixture): Promise<MapStop[]> {
  return mapStopsResponseSchema.parse(JSON.parse(await readFile(join(fixturesDirectory, fixture), 'utf8'))).stops
}

async function everyMapStop(): Promise<MapStop[]> {
  const stops = [...(await mapStopsOf(MapStopsFixture.BelAir)), ...(await mapStopsOf(MapStopsFixture.Cornavin))]

  return stops.filter((stop, at) => stops.findIndex(({ id }) => id === stop.id) === at)
}

function answerFor(stops: readonly MapStop[], box: MapBox): MapStopsResponse {
  const platformsByStopId = new Map(stops.map(({ id, platforms }) => [id, platforms]))

  return { stops: findMapStops({ stops, platformsByStopId }, box) }
}

export async function serveMap(page: Page): Promise<MapRequests> {
  const stops = await everyMapStop()
  const requests: MapRequests = { stopBoxes: [], tiles: [] }

  await page.route('**/v1/map-stops', async (route) => {
    const box = mapStopsRequestSchema.safeParse(route.request().postDataJSON())

    if (!box.success) {
      await route.fulfill({
        status: invalidRequestStatus,
        json: { error: { code: 'InvalidRequest', message: 'Invalid map stops request' } },
      })
      return
    }

    requests.stopBoxes.push(box.data)
    await route.fulfill({ json: answerFor(stops, box.data), headers: noStore })
  })

  await page.route('**/v1/map/tiles/**', async (route) => {
    const [, zoom, x, y] = tilePath.exec(new URL(route.request().url()).pathname) ?? []
    const name = `${String(zoom)}-${String(x)}-${String(y)}`
    requests.tiles.push(name)

    if (!tileTouchesCoveredArea(Number(zoom), Number(x), Number(y))) {
      await route.fulfill({
        status: notFoundStatus,
        json: { error: { code: ApiErrorCode.InvalidRequest, message: 'Not found' } },
        headers: noStore,
      })
      return
    }

    const body = await readFile(join(tilesDirectory, `${name}.mvt`)).catch(() => undefined)

    await route.fulfill(
      body === undefined
        ? {
            status: unavailableStatus,
            json: { error: { code: ApiErrorCode.MapUnavailable, message: 'The map is unavailable' } },
            headers: noStore,
          }
        : { body, contentType: 'application/vnd.mapbox-vector-tile', headers: noStore },
    )
  })

  return requests
}
