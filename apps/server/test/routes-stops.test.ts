import { Writable } from 'node:stream'
import {
  apiErrorBodySchema,
  ApiErrorCode,
  type Departure,
  type KnownTransportMode,
  type Stop,
  stopBoardSchema,
  stopSearchResponseSchema,
  TransportMode,
} from '@nearby-departures/core'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { fixedServerRun } from './support/server-run.ts'
import {
  DeparturesOutcome,
  type DeparturesResult,
  type DeparturesService,
} from '../src/departures/departures-service.ts'
import { v1Routes } from '../src/routes/v1-routes.ts'
import { normaliseStopName, type StopIndex } from '../src/stop-index/stop-index.ts'
import { TotalKind, type TotalsCounter } from '../src/totals/totals.ts'
import { recordingTotals } from './support/totals.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const authorised = { authorization: `Bearer ${accessToken}` }
const recordedAt = Date.parse('2026-11-19T07:31:56.000+01:00')

const plainpalais: Stop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.19803835721,
  longitude: 6.1428146601,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const belAir: Stop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.20473053612,
  longitude: 6.14304938909,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const annemasse: Stop = {
  id: '8774532',
  name: 'Annemasse',
  latitude: 46.1995,
  longitude: 6.2378,
  modes: [TransportMode.Train],
}
const stops = [plainpalais, belAir, annemasse]
const loadedIndex: StopIndex = {
  stops,
  normalisedNames: stops.map((stop) => normaliseStopName(stop.name)),
  platformsByStopId: new Map(),
  atlasStopCount: 2,
  loadedAt: recordedAt,
}

const tram15: Departure = {
  stopId: plainpalais.id,
  platform: 'A',
  lineId: 'ojp:91015:A',
  directionId: 'H',
  lineCode: '15',
  mode: TransportMode.Tram,
  destination: 'Nations',
  destinationId: 'ch:1:sloid:8592',
  timetabledAt: '2026-11-19T07:36:00+01:00',
  estimatedAt: '2026-11-19T07:37:12+01:00',
  cancelled: false,
  extraTrip: false,
  tripId: '2026-11-19|ch:1:sjyid:100680:15-H-1',
  situationIds: [],
}

interface DeparturesCall {
  stops: Pick<Stop, 'id' | 'name'>[]
  hiddenModes: readonly KnownTransportMode[]
}

function fakeDepartures(result: DeparturesResult): DeparturesService & { calls: DeparturesCall[] } {
  const calls: DeparturesCall[] = []
  return {
    calls,
    departuresAt(asked, hiddenModes) {
      calls.push({ stops: [...asked], hiddenModes })
      return Promise.resolve(result)
    },
  }
}

const assembled: DeparturesResult = {
  outcome: DeparturesOutcome.Departures,
  generatedAt: '2026-11-19T06:31:58.107Z',
  departures: [tram15],
  partialStopIds: [],
}

let index: StopIndex | undefined
let departures: ReturnType<typeof fakeDepartures>
let app: FastifyInstance
let logOutput: string

async function appWith(service: DeparturesService, totals?: TotalsCounter): Promise<FastifyInstance> {
  const stopIndex = { current: () => index }
  return buildApp({
    accessToken,
    ...fixedServerRun,
    stopIndex,
    v1Routes: v1Routes({
      stopIndex,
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

async function get(url: string, headers: Record<string, string> = authorised) {
  return app.inject({ method: 'GET', url, headers })
}

async function search(body: unknown, headers: Record<string, string> = authorised) {
  return app.inject({
    method: 'POST',
    url: '/v1/stops/search',
    headers: { ...headers, 'content-type': 'application/json' },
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

describe('POST /v1/stops/search (contracts/http-api.md, FR-027, AS-7.2)', () => {
  it('answers the matching stops, best first without a position', async () => {
    const response = await search({ q: 'plainp' })
    expect(response.statusCode).toBe(200)
    expect(stopSearchResponseSchema.parse(response.json())).toEqual({ stops: [plainpalais] })
  })

  it('folds accents and case, and finds the French railway stations', async () => {
    expect(stopSearchResponseSchema.parse((await search({ q: 'GENÈVE bel' })).json()).stops).toEqual([belAir])
    expect(stopSearchResponseSchema.parse((await search({ q: 'annem' })).json()).stops).toEqual([annemasse])
  })

  it('answers the nearest matching stops first with the position (spec session 2026-11-28)', async () => {
    const nearBelAir = { latitude: belAir.latitude, longitude: belAir.longitude }
    const nearPlainpalais = { latitude: plainpalais.latitude, longitude: plainpalais.longitude }

    expect(stopSearchResponseSchema.parse((await search({ q: 'geneve', position: nearBelAir })).json()).stops).toEqual([
      belAir,
      plainpalais,
    ])
    expect(
      stopSearchResponseSchema.parse((await search({ q: 'geneve', position: nearPlainpalais })).json()).stops,
    ).toEqual([plainpalais, belAir])
  })

  it.each([
    ['without a query', {}],
    ['with 1 character', { q: 'p' }],
    ['with more than 60 characters', { q: 'a'.repeat(61) }],
    ['with a position missing its longitude', { q: 'plainp', position: { latitude: 46.2 } }],
    ['with an unknown field', { q: 'plainp', radiusMeters: 300 }],
  ])('refuses a search %s', async (_case, body) => {
    const response = await search(body)
    expect(response.statusCode).toBe(400)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.InvalidRequest)
  })

  it('no longer answers the old GET search with a query string', async () => {
    const response = await get('/v1/stops/search?q=plainp')
    expect(response.statusCode).toBe(404)
  })

  it('needs the access token', async () => {
    const response = await search({ q: 'plainp' }, {})
    expect(response.statusCode).toBe(401)
  })

  it('says the stop index is not loaded yet', async () => {
    index = undefined
    const response = await search({ q: 'plainp' })
    expect(response.statusCode).toBe(503)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.StopIndexUnavailable)
  })

  it('logs the route pattern, never the searched text nor the position (FR-004, SC-006)', async () => {
    await search({ q: 'plainp', position: { latitude: 46.20473053612, longitude: 6.14304938909 } })
    expect(logOutput).toContain('/v1/stops/search')
    for (const forbidden of ['plainp', '46.2047', '6.1430', 'latitude', 'longitude', 'position']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })
})

describe('GET /v1/stops/{stopId}/departures (contracts/http-api.md, AS-7.3)', () => {
  it('answers the board of the stop, without distances', async () => {
    const response = await get(`/v1/stops/${plainpalais.id}/departures`)
    expect(response.statusCode).toBe(200)
    expect(stopBoardSchema.parse(response.json())).toEqual({
      generatedAt: '2026-11-19T06:31:58.107Z',
      stops: [plainpalais],
      departures: [tram15],
      hiddenModes: [],
      partialStopIds: [],
    })
    expect(response.json()).not.toHaveProperty(['stops', 0, 'distanceMeters'])
    expect(departures.calls).toEqual([{ stops: [plainpalais], hiddenModes: [] }])
  })

  it('answers the board of a French railway station', async () => {
    const response = await get(`/v1/stops/${annemasse.id}/departures`)
    expect(stopBoardSchema.parse(response.json()).stops).toEqual([annemasse])
  })

  it('passes the hidden modes to the departures and echoes them', async () => {
    const response = await get(`/v1/stops/${plainpalais.id}/departures?hiddenModes=Boat,Train`)
    expect(stopBoardSchema.parse(response.json()).hiddenModes).toEqual([TransportMode.Boat, TransportMode.Train])
    expect(departures.calls[0]?.hiddenModes).toEqual([TransportMode.Boat, TransportMode.Train])
  })

  it('reads an empty list of hidden modes as none hidden', async () => {
    const response = await get(`/v1/stops/${plainpalais.id}/departures?hiddenModes=`)
    expect(response.statusCode).toBe(200)
    expect(departures.calls[0]?.hiddenModes).toEqual([])
  })

  it.each([
    ['an unknown mode', 'Boat,Rocket'],
    ['every mode', 'Bus,Tram,Train,Boat,CableTransport'],
    ['Unknown', 'Unknown'],
    ['a mode twice', 'Boat,Boat'],
  ])('refuses %s among the hidden modes', async (_case, hiddenModes) => {
    const response = await get(`/v1/stops/${plainpalais.id}/departures?hiddenModes=${hiddenModes}`)
    expect(response.statusCode).toBe(400)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.InvalidRequest)
    expect(departures.calls).toEqual([])
  })

  it.each([
    ['unknown', 'ch:1:sloid:99999'],
    ['malformed', 'not-a-stop'],
  ])('answers 404 InvalidRequest for an %s stop id, without asking any departure', async (_case, stopId) => {
    const response = await get(`/v1/stops/${encodeURIComponent(stopId)}/departures`)
    expect(response.statusCode).toBe(404)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.InvalidRequest)
    expect(departures.calls).toEqual([])
  })

  it('says the data provider is unavailable', async () => {
    await app.close()
    app = await appWith(fakeDepartures({ outcome: DeparturesOutcome.ProviderUnavailable, detail: 'timeout' }))
    const response = await get(`/v1/stops/${plainpalais.id}/departures`)
    expect(response.statusCode).toBe(502)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.ProviderUnavailable)
  })

  it('says the data budget is used up, and when to try again', async () => {
    await app.close()
    app = await appWith(fakeDepartures({ outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: 120 }))
    const response = await get(`/v1/stops/${plainpalais.id}/departures`)
    expect(response.statusCode).toBe(503)
    expect(apiErrorBodySchema.parse(response.json()).error).toMatchObject({
      code: ApiErrorCode.QuotaReached,
      retryAfterSeconds: 120,
    })
  })

  it('says the stop index is not loaded yet', async () => {
    index = undefined
    const response = await get(`/v1/stops/${plainpalais.id}/departures`)
    expect(response.statusCode).toBe(503)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.StopIndexUnavailable)
  })

  it('needs the access token', async () => {
    expect((await get(`/v1/stops/${plainpalais.id}/departures`, {})).statusCode).toBe(401)
  })

  it('has no HEAD route, so a HEAD asks no departure', async () => {
    const response = await app.inject({
      method: 'HEAD',
      url: `/v1/stops/${plainpalais.id}/departures`,
      headers: authorised,
    })

    expect(response.statusCode).toBe(404)
    expect(departures.calls).toEqual([])
  })
})

describe('the stop routes count their answers (004 data-model "Totals", FR-028a)', () => {
  async function countedFor(
    request: (counting: FastifyInstance) => Promise<unknown>,
    service: DeparturesService = departures,
  ): Promise<TotalKind[]> {
    const totals = recordingTotals()
    const counting = await appWith(service, totals)
    await request(counting)
    await counting.close()

    return totals.counted
  }

  it.each([
    ['a board', `/v1/stops/${plainpalais.id}/departures`],
    ['an unknown stop', '/v1/stops/ch:1:sloid:1/departures'],
    ['a refused list of modes', `/v1/stops/${plainpalais.id}/departures?hiddenModes=Plane`],
  ])('counts StopBoardsAnswered once for %s', async (_answer, url) => {
    expect(await countedFor((counting) => counting.inject({ method: 'GET', url, headers: authorised }))).toEqual([
      TotalKind.StopBoardsAnswered,
    ])
  })

  it('counts StopBoardsAnswered once when the provider fails', async () => {
    const failing = fakeDepartures({ outcome: DeparturesOutcome.ProviderUnavailable, detail: 'timeout' })

    expect(
      await countedFor(
        (counting) => counting.inject({ method: 'GET', url: `/v1/stops/${belAir.id}/departures`, headers: authorised }),
        failing,
      ),
    ).toEqual([TotalKind.StopBoardsAnswered])
  })

  it.each([
    ['a search', { q: 'plainpalais' }],
    ['a refused search', { q: 'p' }],
  ])('counts SearchesAnswered once for %s', async (_answer, body) => {
    expect(
      await countedFor((counting) =>
        counting.inject({
          method: 'POST',
          url: '/v1/stops/search',
          headers: { ...authorised, 'content-type': 'application/json' },
          payload: JSON.stringify(body),
        }),
      ),
    ).toEqual([TotalKind.SearchesAnswered])
  })

  it('counts nothing for requests refused for their token, a search body that is not JSON or a HEAD', async () => {
    expect(
      await countedFor(async (counting) => {
        await counting.inject({ method: 'GET', url: `/v1/stops/${belAir.id}/departures` })
        await counting.inject({ method: 'POST', url: '/v1/stops/search', payload: { q: 'plainpalais' } })
        await counting.inject({ method: 'HEAD', url: `/v1/stops/${belAir.id}/departures`, headers: authorised })
        await counting.inject({
          method: 'POST',
          url: '/v1/stops/search',
          headers: { ...authorised, 'content-type': 'application/json' },
          payload: '{"q": "plain',
        })
      }),
    ).toEqual([])
  })
})
