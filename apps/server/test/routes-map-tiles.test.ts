import { randomBytes } from 'node:crypto'
import { Writable } from 'node:stream'
import { gunzipSync, gzipSync } from 'node:zlib'
import { apiErrorBodySchema, ApiErrorCode } from '@nearby-departures/core'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { fixedServerRun } from './support/server-run.ts'
import { type DebugExchange, type DebugLog } from '../src/debug-log.ts'
import type { TileId } from '../src/map/tile-cache.ts'
import { type TileAnswer, TileAnswerKind, type TileRelay } from '../src/map/tile-relay.ts'
import { mapTilesRoutes } from '../src/routes/map-tiles.ts'
import { TotalKind } from '../src/totals/totals.ts'
import { type RecordingTotals, recordingTotals } from './support/totals.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const authorised = { authorization: `Bearer ${accessToken}` }
const tileBody = Buffer.concat([Buffer.from([0x1a, 0x88, 0x27]), randomBytes(5000)])
const gzipBody = gzipSync(tileBody)
const belAirTile = '/v1/map/tiles/14/8471/5815'

let answer: TileAnswer | Error
let totals: RecordingTotals
let asked: TileId[]
let app: FastifyInstance
let logOutput: string
let debugExchanges: DebugExchange[]

const relay: Pick<TileRelay, 'tile'> = {
  tile(tile) {
    asked.push(tile)

    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  },
}
const debugLog: DebugLog = {
  write(exchange) {
    debugExchanges.push(exchange)
  },
}

async function get(url: string, headers: Record<string, string> = authorised) {
  return app.inject({ method: 'GET', url, headers: { 'accept-encoding': 'gzip, br', ...headers } })
}

function errorCodeOf(body: unknown): ApiErrorCode {
  return apiErrorBodySchema.parse(body).error.code
}

beforeEach(async () => {
  totals = recordingTotals()
  answer = { kind: TileAnswerKind.Tile, body: gzipBody }
  asked = []
  logOutput = ''
  debugExchanges = []
  app = await buildApp({
    accessToken,
    ...fixedServerRun,
    stopIndex: { current: () => undefined },
    v1Routes: mapTilesRoutes({ tileRelay: relay, totals }),
    debugLog,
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
  vi.restoreAllMocks()
})

describe('GET /v1/map/tiles/:z/:x/:y (contracts/map-api.md, research R4)', () => {
  it('answers the cached bytes as a gzip vector tile, not compressed a second time', async () => {
    const response = await get(belAirTile)

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('application/vnd.mapbox-vector-tile')
    expect(response.headers['content-encoding']).toBe('gzip')
    expect(response.rawPayload.equals(gzipBody)).toBe(true)
    expect(gunzipSync(response.rawPayload).equals(tileBody)).toBe(true)
    expect(gzipBody.byteLength).toBeGreaterThan(4096)
    expect(asked).toEqual([{ zoom: 14, x: 8471, y: 5815 }])
  })

  it('is never kept on the way and carries no validator', async () => {
    const response = await get(belAirTile)

    expect(response.headers['cache-control']).toBe('no-store')

    for (const header of ['etag', 'last-modified', 'expires', 'age']) {
      expect(response.headers[header]).toBeUndefined()
    }
  })

  it('answers 503 MapUnavailable with a fixed message when the tile cannot be had', async () => {
    answer = { kind: TileAnswerKind.Unavailable }
    const response = await get(belAirTile)

    expect(response.statusCode).toBe(503)
    expect(response.json()).toEqual({ error: { code: ApiErrorCode.MapUnavailable, message: 'The map is unavailable' } })
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it.each([
    ['a zoom below 9', '/v1/map/tiles/8/132/90'],
    ['a zoom above 14', '/v1/map/tiles/15/16943/11630'],
    ['a tile outside the covered area', '/v1/map/tiles/14/8299/5636'],
    ['a leading zero', '/v1/map/tiles/14/08471/5815'],
    ['a sign', '/v1/map/tiles/14/+8471/5815'],
    ['a negative number', '/v1/map/tiles/14/-1/5815'],
    ['a decimal', '/v1/map/tiles/14/8471.0/5815'],
    ['an exponent', '/v1/map/tiles/14/8471/5.815e3'],
    ['a word', '/v1/map/tiles/14/x/5815'],
    ['a file extension', '/v1/map/tiles/14/8471/5815.mvt'],
    ['a number too large to be exact', '/v1/map/tiles/14/8471/99999999999999999999'],
    ['an empty part', '/v1/map/tiles/14//5815'],
  ])('answers 404 with no disk or upstream access for %s', async (_what, url) => {
    const response = await get(url)

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ error: { code: ApiErrorCode.InvalidRequest, message: 'Not found' } })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(asked).toEqual([])
  })

  it('takes the lowest and the highest zoom of the contract', async () => {
    expect((await get('/v1/map/tiles/9/264/181')).statusCode).toBe(200)
    expect((await get('/v1/map/tiles/14/8471/5815')).statusCode).toBe(200)
    expect(asked).toEqual([
      { zoom: 9, x: 264, y: 181 },
      { zoom: 14, x: 8471, y: 5815 },
    ])
  })

  it('has no HEAD route', async () => {
    const response = await app.inject({ method: 'HEAD', url: belAirTile, headers: authorised })

    expect(response.statusCode).toBe(404)
    expect(asked).toEqual([])
  })

  it('requires the access token', async () => {
    const response = await get(belAirTile, {})

    expect(response.statusCode).toBe(401)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.Unauthorized)
    expect(asked).toEqual([])
  })

  it('logs the route pattern only, never the tile', async () => {
    await get(belAirTile)
    answer = { kind: TileAnswerKind.Unavailable }
    await get('/v1/map/tiles/14/8471/5814')
    await get('/v1/map/tiles/14/08471/5815')

    expect(logOutput).toContain('"route":"/v1/map/tiles/:z/:x/:y"')

    for (const forbidden of ['8471', '5815', '5814', '/14/']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })

  it('answers 503 and logs nothing of the failure when the relay fails: no file path, no address', async () => {
    answer = new Error('EACCES: permission denied, open /data/map-tiles/shortbread_v1/14-8471-5815.mvt.gz')
    const response = await get(belAirTile)

    expect(response.statusCode).toBe(503)
    expect(errorCodeOf(response.json())).toBe(ApiErrorCode.MapUnavailable)
    expect(logOutput).toContain('"route":"/v1/map/tiles/:z/:x/:y"')

    for (const forbidden of ['8471', '5815', 'EACCES', 'map-tiles', 'mvt']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })

  it("writes to the owner's debug log the request it received and the size of its answer, never the tile's bytes", async () => {
    await get(belAirTile)

    expect(debugExchanges).toHaveLength(1)
    expect(debugExchanges[0]).toMatchObject({
      kind: 'Incoming',
      method: 'GET',
      url: belAirTile,
      statusCode: 200,
      responseBodyBytes: gzipBody.byteLength,
    })
    expect(debugExchanges[0]).not.toHaveProperty('responseBody')
  })
})

describe('GET /v1/map/tiles counts its answers (004 data-model "Totals", FR-028a)', () => {
  it('counts MapPiecesAnswered once for a piece, and nothing more', async () => {
    await get(belAirTile)

    expect(totals.counted).toEqual([TotalKind.MapPiecesAnswered])
  })

  const none: TileAnswer = { kind: TileAnswerKind.Unavailable }
  const thrown = new Error('ENOSPC: no space left on device')

  it.each<[string, TileAnswer | Error, string]>([
    ['the relay had none', none, belAirTile],
    ['the relay threw', thrown, belAirTile],
    ['the piece is outside the covered area', none, '/v1/map/tiles/14/0/0'],
    ['the address is malformed', none, '/v1/map/tiles/14/08471/5815'],
  ])('counts MapPiecesAnswered and MapPiecesUnavailable once each when %s', async (_case, given, url) => {
    answer = given

    await get(url)

    expect(totals.counted).toEqual([TotalKind.MapPiecesAnswered, TotalKind.MapPiecesUnavailable])
  })

  it('counts nothing for a request refused for its token', async () => {
    await get(belAirTile, {})

    expect(totals.counted).toEqual([])
  })
})
