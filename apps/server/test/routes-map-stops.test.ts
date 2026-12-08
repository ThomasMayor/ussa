import { Writable } from 'node:stream'
import {
  apiErrorBodySchema,
  ApiErrorCode,
  boxAround,
  type MapPlatform,
  mapStopsResponseSchema,
  type Stop,
  TransportMode,
} from '@nearby-departures/core'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { fixedServerRun } from './support/server-run.ts'
import type { DeparturesService } from '../src/departures/departures-service.ts'
import { v1Routes } from '../src/routes/v1-routes.ts'
import type { StopIndex } from '../src/stop-index/stop-index.ts'
import { TotalKind } from '../src/totals/totals.ts'
import { type RecordingTotals, recordingTotals } from './support/totals.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const authorised = { authorization: `Bearer ${accessToken}` }
const belAir: Stop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.20473053612,
  longitude: 6.14304938909,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const cornavin: Stop = {
  id: 'ch:1:sloid:87057',
  name: 'Genève, gare Cornavin',
  latitude: 46.20973474672,
  longitude: 6.14243773412,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const platformA: MapPlatform = { designation: 'A', latitude: 46.20486923237, longitude: 6.14346458213 }
const loadedIndex: StopIndex = {
  stops: [cornavin, belAir],
  normalisedNames: ['geneve gare cornavin', 'geneve bel air'],
  platformsByStopId: new Map([[belAir.id, [platformA]]]),
  atlasStopCount: 2,
  loadedAt: Date.parse('2026-12-01T08:00:00+01:00'),
}
const box = boxAround(belAir, 300)
const neverAsked: DeparturesService = {
  departuresAt: () => Promise.reject(new Error('The map stops route asks for no departure')),
}

let index: StopIndex | undefined
let totals: RecordingTotals
let app: FastifyInstance
let logOutput: string

async function mapStops(body: unknown, headers: Record<string, string> = authorised) {
  return app.inject({
    method: 'POST',
    url: '/v1/map-stops',
    headers: { ...headers, 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })
}

function errorCodeOf(body: unknown): ApiErrorCode {
  return apiErrorBodySchema.parse(body).error.code
}

beforeEach(async () => {
  totals = recordingTotals()
  index = loadedIndex
  logOutput = ''
  const stopIndex = { current: () => index }
  app = await buildApp({
    accessToken,
    ...fixedServerRun,
    stopIndex,
    v1Routes: v1Routes({ stopIndex, departures: neverAsked, totals }),
    logStream: new Writable({
      write(chunk: Buffer, _encoding, done) {
        logOutput += chunk.toString()
        done()
      },
    }),
  })
})

afterEach(async () => {
  await app.close()
})

describe('POST /v1/map-stops (contracts/map-api.md, FR-005, research R7)', () => {
  it('answers the stops of the box with their platforms, nearest the centre first', async () => {
    const response = await mapStops(boxAround(belAir, 800))

    expect(response.statusCode).toBe(200)
    expect(mapStopsResponseSchema.parse(response.json())).toEqual({
      stops: [
        { ...belAir, platforms: [platformA] },
        { ...cornavin, platforms: [] },
      ],
    })
  })

  it('answers an empty list for a box without a stop', async () => {
    const response = await mapStops(boxAround({ latitude: 46.9, longitude: 8.2 }, 300))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ stops: [] })
  })

  it('is never kept by a cache on the way', async () => {
    expect((await mapStops(box)).headers['cache-control']).toBe('no-store')
    expect((await mapStops({ ...box, north: 48 })).headers['cache-control']).toBe('no-store')
  })

  it.each([
    ['south above north', { ...box, south: box.north, north: box.south }],
    ['a box wider than 0.09°', { ...box, east: box.west + 0.1 }],
    ['a box higher than 0.06°', { ...box, north: box.south + 0.07 }],
    ['a box outside the covered area', { south: 48.85, west: 2.34, north: 48.86, east: 2.36 }],
    ['an unknown field', { ...box, zoom: 15 }],
    ['a position instead of a box', { latitude: 46.2, longitude: 6.14 }],
    ['no body', undefined],
  ])('answers 400 InvalidRequest for %s', async (_what, body) => {
    const response = await mapStops(body)

    expect(response.statusCode).toBe(400)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.InvalidRequest)
  })

  it('answers 503 StopIndexUnavailable while the stop index loads', async () => {
    index = undefined
    const response = await mapStops(box)

    expect(response.statusCode).toBe(503)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.StopIndexUnavailable)
  })

  it('requires the access token', async () => {
    const response = await mapStops(box, {})

    expect(response.statusCode).toBe(401)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.Unauthorized)
    expect((await mapStops(box, { authorization: 'Bearer wrong-token-wrong-token-wrong-token' })).statusCode).toBe(401)
  })

  it('has no GET form: the box never travels in an address', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/map-stops?south=${String(box.south)}&west=${String(box.west)}`,
      headers: authorised,
    })

    expect(response.statusCode).toBe(404)
  })

  it('logs the route pattern only: no edge of the box, no stop, no body', async () => {
    await mapStops(box)
    await mapStops({ ...box, north: 48 })

    expect(logOutput).toContain('"route":"/v1/map-stops"')

    for (const forbidden of [...Object.values(box).map(String), 'south', 'north', '87387', 'Bel-Air', 'platforms']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })
})

describe('POST /v1/map-stops counts its answers (004 data-model "Totals", FR-028a)', () => {
  it('counts MapStopsAnswered once for a list of stops, for a refused box and while the index loads', async () => {
    await mapStops(boxAround(belAir, 800))
    await mapStops({ south: 1 })
    index = undefined
    await mapStops(boxAround(belAir, 800))

    expect(totals.counted).toEqual([TotalKind.MapStopsAnswered, TotalKind.MapStopsAnswered, TotalKind.MapStopsAnswered])
  })

  it('counts nothing for a request refused for its token, nor for a body that is not JSON', async () => {
    await mapStops(boxAround(belAir, 800), {})
    await app.inject({
      method: 'POST',
      url: '/v1/map-stops',
      headers: { ...authorised, 'content-type': 'application/json' },
      payload: '{"south": 46.1,',
    })

    expect(totals.counted).toEqual([])
  })
})
