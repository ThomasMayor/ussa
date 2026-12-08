import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import {
  apiErrorBodySchema,
  ApiErrorCode,
  type Departure,
  isInDepartureWindow,
  type KnownTransportMode,
  nearbyBoardSchema,
  type Stop,
  TransportMode,
} from '@nearby-departures/core'
import { OjpCallOutcome, type OjpClient, parseStopEvents, StopEventsOutcome } from '@nearby-departures/ojp'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { fixedServerRun } from './support/server-run.ts'
import {
  createDeparturesService,
  DeparturesOutcome,
  type DeparturesResult,
  type DeparturesService,
} from '../src/departures/departures-service.ts'
import { createQuotaGuard } from '../src/departures/quota-guard.ts'
import { createLineColours } from '../src/line-colours/line-colours.ts'
import { nearbyRoutes } from '../src/routes/nearby.ts'
import type { StopIndex } from '../src/stop-index/stop-index.ts'
import { TotalKind, type TotalsCounter } from '../src/totals/totals.ts'
import { recordingTotals } from './support/totals.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const authorised = { authorization: `Bearer ${accessToken}` }
const recordedAt = Date.parse('2026-11-19T07:31:56.000+01:00')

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
const plainpalais: Stop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.19803835721,
  longitude: 6.1428146601,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const loadedIndex: StopIndex = {
  stops: [plainpalais, cornavin, belAir],
  normalisedNames: ['geneve plainpalais', 'geneve gare cornavin', 'geneve bel air'],
  platformsByStopId: new Map(),
  atlasStopCount: 3,
  loadedAt: recordedAt,
}

const tpgPage = readFileSync(join(import.meta.dirname, 'fixtures', 'tpg-lignes.html'), 'utf8')

const position = { latitude: 46.20481, longitude: 6.14321 }
const validRequest = { ...position, radiusMeters: 300, maxStops: 6, hiddenModes: [] }

const fixturesDirectory = join(import.meta.dirname, '..', '..', '..', 'packages', 'ojp', 'test', 'fixtures')
const parsedBelAir = parseStopEvents(
  readFileSync(join(fixturesDirectory, 'stop-events__bel-air-250__2026-11-19T073156.response.xml'), 'utf8'),
)
const belAirDepartures = parsedBelAir.outcome === StopEventsOutcome.Departures ? parsedBelAir.departures : []
const belAirCoverage =
  parsedBelAir.outcome === StopEventsOutcome.Departures ? parsedBelAir.coverage : { resultCount: 0 }

const tram12: Departure = {
  stopId: belAir.id,
  platform: 'C',
  lineId: 'ojp:91012:_x0020_',
  directionId: 'H',
  lineCode: '12',
  mode: TransportMode.Tram,
  destination: 'Bachet-de-Pesay',
  destinationId: 'ch:1:sloid:87075',
  timetabledAt: '2026-11-19T07:34:00+01:00',
  estimatedAt: '2026-11-19T07:35:12+01:00',
  cancelled: false,
  extraTrip: false,
  tripId: '2026-11-19|ch:1:sjyid:100680:12-H-1',
  situationIds: [],
}

interface DeparturesCall {
  stopIds: string[]
  hiddenModes: readonly KnownTransportMode[]
}

function fakeDepartures(result: DeparturesResult): DeparturesService & { calls: DeparturesCall[] } {
  const calls: DeparturesCall[] = []
  return {
    calls,
    departuresAt(stops, hiddenModes) {
      calls.push({ stopIds: stops.map((stop) => stop.id), hiddenModes })
      return Promise.resolve(result)
    },
  }
}

const assembled: DeparturesResult = {
  outcome: DeparturesOutcome.Departures,
  generatedAt: '2026-11-19T06:31:58.107Z',
  departures: [tram12],
  partialStopIds: [belAir.id],
}

let index: StopIndex | undefined
let departures: ReturnType<typeof fakeDepartures>
let app: FastifyInstance
let logOutput: string

async function appWith(service: DeparturesService, totals?: TotalsCounter): Promise<FastifyInstance> {
  return buildApp({
    accessToken,
    ...fixedServerRun,
    stopIndex: { current: () => index },
    v1Routes: nearbyRoutes({
      stopIndex: { current: () => index },
      departures: service,
      now: () => recordedAt,
      ...(totals === undefined ? {} : { totals }),
    }),
    logStream: new Writable({
      write(chunk: Buffer, _encoding, done) {
        logOutput += chunk.toString()
        done()
      },
    }),
  })
}

async function postNearby(body: unknown, target: FastifyInstance = app) {
  return target.inject({
    method: 'POST',
    url: '/v1/nearby',
    headers: { ...authorised, 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })
}

function errorCodeOf(body: unknown): ApiErrorCode {
  return apiErrorBodySchema.parse(body).error.code
}

beforeEach(async () => {
  index = loadedIndex
  logOutput = ''
  departures = fakeDepartures(assembled)
  app = await appWith(departures)
})

afterEach(async () => {
  await app.close()
})

describe('POST /v1/nearby answers a board (contracts/http-api.md, FR-005, FR-006, FR-009)', () => {
  it('returns the nearby stops with their distances, the departures and the hidden modes', async () => {
    const response = await postNearby(validRequest)
    expect(response.statusCode).toBe(200)
    expect(nearbyBoardSchema.parse(response.json())).toEqual({
      generatedAt: '2026-11-19T06:31:58.107Z',
      stops: [{ ...belAir, distanceMeters: 15, walkingDistanceMeters: 20 }],
      departures: [tram12],
      hiddenModes: [],
      partialStopIds: [belAir.id],
    })
    expect(departures.calls).toEqual([{ stopIds: [belAir.id], hiddenModes: [] }])
  })

  it('asks the departures of the stops within the radius, nearest first', async () => {
    await postNearby({ ...validRequest, radiusMeters: 600 })
    await postNearby({ ...validRequest, radiusMeters: 1000 })
    expect(departures.calls.map((call) => call.stopIds)).toEqual([
      [belAir.id, cornavin.id],
      [belAir.id, cornavin.id, plainpalais.id],
    ])
  })

  it('leaves out the stops served only by hidden modes, and asks no departure for them (AS-9.3)', async () => {
    const response = await postNearby({
      ...validRequest,
      radiusMeters: 1000,
      hiddenModes: [TransportMode.Bus, TransportMode.Tram],
    })
    expect(nearbyBoardSchema.parse(response.json()).stops).toEqual([])
    expect(departures.calls).toEqual([])
  })

  it('keeps at most maxStops stops', async () => {
    const response = await postNearby({ ...validRequest, radiusMeters: 1000, maxStops: 2 })
    expect(nearbyBoardSchema.parse(response.json()).stops.map((stop) => stop.id)).toEqual([belAir.id, cornavin.id])
  })

  it('passes the hidden modes to the departures and echoes them', async () => {
    const response = await postNearby({ ...validRequest, hiddenModes: [TransportMode.Boat, TransportMode.Train] })
    expect(nearbyBoardSchema.parse(response.json()).hiddenModes).toEqual([TransportMode.Boat, TransportMode.Train])
    expect(departures.calls[0]?.hiddenModes).toEqual([TransportMode.Boat, TransportMode.Train])
  })

  it('answers an empty board when no stop is within the radius, without asking any departure', async () => {
    const response = await postNearby({ ...validRequest, latitude: 46.4, longitude: 6.45 })
    expect(response.statusCode).toBe(200)
    expect(nearbyBoardSchema.parse(response.json())).toEqual({
      generatedAt: new Date(recordedAt).toISOString(),
      stops: [],
      departures: [],
      hiddenModes: [],
      partialStopIds: [],
    })
    expect(departures.calls).toEqual([])
  })

  it('builds the board from the recorded Bel-Air answer through the departures service', async () => {
    const ojpClient: OjpClient = {
      stopDepartures: () =>
        Promise.resolve({
          outcome: OjpCallOutcome.Departures,
          departures: belAirDepartures,
          coverage: belAirCoverage,
          quota: {},
        }),
    }
    const service = createDeparturesService({ ojpClient, guard: createQuotaGuard(), now: () => recordedAt })
    const withService = await appWith(service)
    const board = nearbyBoardSchema.parse((await postNearby(validRequest, withService)).json())
    await withService.close()
    expect(board.departures.length).toBeGreaterThan(50)
    expect(board.departures).toEqual(belAirDepartures.filter((departure) => isInDepartureWindow(departure, recordedAt)))
  })

  it('still answers the board, without colours, when the TPG table could not be read (FR-011a)', async () => {
    const dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-routes-no-colours-'))
    const problems: string[] = []
    const lineColours = createLineColours({
      dataDirectory,
      fetch: () => Promise.reject(new Error('No download in tests')),
      onProblem: (problem) => problems.push(problem),
    })
    await lineColours.start()
    const ojpClient: OjpClient = {
      stopDepartures: () =>
        Promise.resolve({
          outcome: OjpCallOutcome.Departures,
          departures: belAirDepartures,
          coverage: belAirCoverage,
          quota: {},
        }),
    }
    const service = createDeparturesService({
      ojpClient,
      guard: createQuotaGuard(),
      now: () => recordedAt,
      lineColours,
    })
    const withService = await appWith(service)
    const response = await postNearby(validRequest, withService)
    await withService.close()
    await lineColours.stop()
    await rm(dataDirectory, { recursive: true, force: true })

    expect(response.statusCode).toBe(200)
    const board = nearbyBoardSchema.parse(response.json())
    expect(board.departures.length).toBeGreaterThan(50)
    expect(board.departures.some(({ lineColour }) => lineColour !== undefined)).toBe(false)
    expect(problems).toEqual([expect.stringContaining('No download in tests')])
  })

  it('sends the TPG line colours read from the recorded TPG page (FR-011a)', async () => {
    const dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-routes-colours-'))
    await writeFile(join(dataDirectory, 'tpg-lines.html'), tpgPage)
    await writeFile(join(dataDirectory, 'tpg-lines.meta.json'), JSON.stringify({ fetchedAt: Date.now() }))
    const lineColours = createLineColours({
      dataDirectory,
      fetch: () => Promise.reject(new Error('No download in tests')),
    })
    await lineColours.start()
    const ojpClient: OjpClient = {
      stopDepartures: () =>
        Promise.resolve({
          outcome: OjpCallOutcome.Departures,
          departures: belAirDepartures,
          coverage: belAirCoverage,
          quota: {},
        }),
    }
    const service = createDeparturesService({
      ojpClient,
      guard: createQuotaGuard(),
      now: () => recordedAt,
      lineColours,
    })
    const withService = await appWith(service)
    const board = nearbyBoardSchema.parse((await postNearby(validRequest, withService)).json())
    await withService.close()
    await lineColours.stop()
    await rm(dataDirectory, { recursive: true, force: true })

    const tram14 = board.departures.find(({ lineCode, mode }) => lineCode === '14' && mode === TransportMode.Tram)
    expect(tram14?.lineColour).toBe('#5A1E82')
    const coloured = board.departures.filter(({ lineColour }) => lineColour !== undefined)
    expect(coloured.every(({ operatorId }) => operatorId === 'ojp:881')).toBe(true)
  })
})

describe('POST /v1/nearby validates its body (contracts/http-api.md)', () => {
  it.each([
    ['a missing field', { latitude: 46.2, longitude: 6.14, radiusMeters: 300, maxStops: 6 }],
    ['an extra field', { ...validRequest, accuracyMeters: 12 }],
    ['a radius outside the steps', { ...validRequest, radiusMeters: 500 }],
    ['more than 6 stops', { ...validRequest, maxStops: 7 }],
    ['no stop', { ...validRequest, maxStops: 0 }],
    ['every mode hidden', { ...validRequest, hiddenModes: ['Bus', 'Tram', 'Train', 'Boat', 'CableTransport'] }],
    ['the Unknown mode hidden', { ...validRequest, hiddenModes: ['Unknown'] }],
    ['a latitude out of range', { ...validRequest, latitude: 91 }],
    ['a position given as text', { ...validRequest, latitude: '46.2' }],
    ['an array body', [validRequest]],
  ])('answers 400 InvalidRequest for %s, without asking any departure', async (_case, body) => {
    const response = await postNearby(body)
    expect(response.statusCode).toBe(400)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.InvalidRequest)
    expect(departures.calls).toEqual([])
  })

  it('answers 400 InvalidRequest without a body', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/nearby', headers: authorised })
    expect(response.statusCode).toBe(400)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.InvalidRequest)
  })

  it('requires the access token', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/nearby', payload: validRequest })
    expect(response.statusCode).toBe(401)
    expect(departures.calls).toEqual([])
  })
})

describe('POST /v1/nearby failures (contracts/http-api.md, constitution IV)', () => {
  it('answers 503 StopIndexUnavailable before the first stop index is loaded', async () => {
    index = undefined
    const response = await postNearby(validRequest)
    expect(response.statusCode).toBe(503)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.StopIndexUnavailable)
    expect(departures.calls).toEqual([])
  })

  it('answers 502 ProviderUnavailable when a stop call fails, without the provider detail', async () => {
    const failing = await appWith(
      fakeDepartures({ outcome: DeparturesOutcome.ProviderUnavailable, detail: 'HTTP 500' }),
    )
    const response = await postNearby(validRequest, failing)
    await failing.close()
    expect(response.statusCode).toBe(502)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.ProviderUnavailable)
    expect(response.body).not.toContain('HTTP 500')
  })

  it('answers 503 QuotaReached with the retry time', async () => {
    const refusing = await appWith(fakeDepartures({ outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: 300 }))
    const response = await postNearby(validRequest, refusing)
    await refusing.close()
    expect(response.statusCode).toBe(503)
    expect(apiErrorBodySchema.parse(response.json()).error).toMatchObject({
      code: ApiErrorCode.QuotaReached,
      retryAfterSeconds: 300,
    })
  })
})

describe('POST /v1/nearby never echoes or logs the position (FR-004, SC-006)', () => {
  it('leaves the position out of the answer', async () => {
    const response = await postNearby(validRequest)
    expect(response.body).not.toContain(String(position.latitude))
    expect(response.body).not.toContain(String(position.longitude))
    expect(response.json()).not.toHaveProperty('position')
    expect(response.json()).not.toHaveProperty('latitude')
  })

  it('logs neither the position nor the body, on success or failure', async () => {
    await postNearby(validRequest)
    await postNearby({ ...validRequest, radiusMeters: 500 })
    index = undefined
    await postNearby(validRequest)
    expect(logOutput).toContain('/v1/nearby')
    for (const forbidden of [String(position.latitude), String(position.longitude), 'latitude', 'longitude']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })

  it('logs the provider failure detail without the position, the body or the stop', async () => {
    const failing = await appWith(
      fakeDepartures({ outcome: DeparturesOutcome.ProviderUnavailable, detail: 'HTTP 500' }),
    )
    await postNearby(validRequest, failing)
    await failing.close()
    expect(logOutput).toContain('data provider unavailable')
    expect(logOutput).toContain('HTTP 500')
    for (const forbidden of [String(position.latitude), String(position.longitude), 'latitude', belAir.id, 'Bel-Air']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })
})

describe('POST /v1/nearby counts its answers (004 data-model "Totals", FR-028a)', () => {
  it.each([
    ['a board', () => fakeDepartures(assembled), validRequest],
    ['a refused body', () => fakeDepartures(assembled), { ...validRequest, maxStops: 0 }],
    [
      'a failure of the provider',
      () => fakeDepartures({ outcome: DeparturesOutcome.ProviderUnavailable, detail: 'x' }),
      validRequest,
    ],
  ])('counts NearbyBoardsAnswered once for %s, and nothing else', async (_answer, service, body) => {
    const totals = recordingTotals()
    const counting = await appWith(service(), totals)

    await postNearby(body, counting)
    await counting.close()

    expect(totals.counted).toEqual([TotalKind.NearbyBoardsAnswered])
  })

  it('counts nothing for a request refused for its token, nor for a body that is not JSON', async () => {
    const totals = recordingTotals()
    const counting = await appWith(departures, totals)

    await counting.inject({ method: 'POST', url: '/v1/nearby', payload: validRequest })
    await counting.inject({
      method: 'POST',
      url: '/v1/nearby',
      headers: { ...authorised, 'content-type': 'application/json' },
      payload: '{"latitude": 46.2047,',
    })
    await counting.close()

    expect(totals.counted).toEqual([])
  })
})
