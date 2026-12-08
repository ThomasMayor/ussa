import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { boxAround, type Stop, TransportMode } from '@nearby-departures/core'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createTileRelay } from '../src/map/tile-relay.ts'
import { writeFilesAtomically } from '../src/remote-files/atomic-files.ts'
import { v1Routes } from '../src/routes/v1-routes.ts'
import { normaliseStopName, type StopIndex } from '../src/stop-index/stop-index.ts'
import { totalsFileSchema } from '../src/totals/totals.ts'
import { createTotalsStore, totalsFileName, type TotalsStore } from '../src/totals/totals-store.ts'
import { belAirDepartures, serviceWith, serving } from './support/departures.ts'
import { fixedServerRun } from './support/server-run.ts'
import { memoryCache } from './support/tile-relay.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const authorised = { authorization: `Bearer ${accessToken}` }
const phoneAddress = '203.0.113.77'
const markedLatitude = 46.204731
const markedLongitude = 6.143049
const markedSearch = 'Bel-Air Zqxj'
const markedStop: Stop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air Zqxj',
  latitude: markedLatitude,
  longitude: markedLongitude,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const markedPiece = { z: 14, x: 8471, y: 5815 }
const tileBody = Buffer.from([0x1a, 0x03, 0x01, 0x02, 0x03])
const index: StopIndex = {
  stops: [markedStop],
  normalisedNames: [normaliseStopName(markedStop.name)],
  platformsByStopId: new Map(),
  atlasStopCount: 1,
  loadedAt: Date.parse('2026-11-19T04:00:00+01:00'),
}
const markedValues = [
  String(markedLatitude),
  String(markedLongitude),
  '46.20',
  '6.14',
  '87387',
  'Zqxj',
  'zqxj',
  String(markedPiece.x),
  String(markedPiece.y),
  '5814',
  accessToken,
  phoneAddress,
]

let dataDirectory: string
let store: TotalsStore
let writeFiles: Mock<typeof writeFilesAtomically>
let app: FastifyInstance

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-totals-privacy-'))
  writeFiles = vi.fn<typeof writeFilesAtomically>((directory, files) => writeFilesAtomically(directory, files))
  store = createTotalsStore({ dataDirectory, writeFiles })
  await store.load()
  store.start()

  const tiles = memoryCache()
  tiles.put({ zoom: 14, x: 8471, y: 5814 }, tileBody, Date.now())
  const stopIndex = { current: () => index }
  app = await buildApp({
    accessToken,
    ...fixedServerRun,
    stopIndex,
    v1Routes: v1Routes({
      stopIndex,
      departures: serviceWith(serving({ [markedStop.id]: belAirDepartures }), Date.now, store).service,
      tileRelay: createTileRelay({
        cache: tiles,
        fetch: () => Promise.resolve(new Response(tileBody)),
        contact: 'carte@example.ch',
        totals: store,
      }),
      totals: store,
    }),
    logStream: new Writable({
      write: (_chunk, _encoding, done) => {
        done()
      },
    }),
  })
})

afterEach(async () => {
  await app.close()
  await store.stop()
  await rm(dataDirectory, { recursive: true, force: true })
})

async function asPhone(method: 'GET' | 'POST', url: string, body?: unknown) {
  return app.inject({
    method,
    url,
    remoteAddress: phoneAddress,
    headers: { ...authorised, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
  })
}

describe('the totals hold nothing of a request (004 FR-028a, constitution III, T020)', () => {
  it('writes, after one request of every kind made with marked values, none of them and no time finer than the day', async () => {
    await asPhone('POST', '/v1/nearby', {
      latitude: markedLatitude,
      longitude: markedLongitude,
      radiusMeters: 300,
      maxStops: 6,
      hiddenModes: [],
    })
    await asPhone('GET', `/v1/stops/${markedStop.id}/departures`)
    await asPhone('POST', '/v1/stops/search', {
      q: markedSearch,
      position: { latitude: markedLatitude, longitude: markedLongitude },
    })
    await asPhone('POST', '/v1/map-stops', boxAround(markedStop, 300))
    await asPhone('GET', `/v1/map/tiles/${String(markedPiece.z)}/${String(markedPiece.x)}/${String(markedPiece.y)}`)
    await asPhone('GET', `/v1/map/tiles/14/${String(markedPiece.x)}/5814`)
    await store.stop()

    const text = await readFile(join(dataDirectory, totalsFileName), 'utf8')
    const file = totalsFileSchema.parse(JSON.parse(text))

    expect(text).toBe(`${JSON.stringify(file)}\n`)
    expect(Object.keys(file.days)).toHaveLength(1)
    expect(Object.values(file.days)[0]).toMatchObject({
      NearbyBoardsAnswered: 1,
      StopBoardsAnswered: 1,
      SearchesAnswered: 1,
      MapStopsAnswered: 1,
      MapPiecesAnswered: 2,
      MapPiecesFromDisk: 1,
      MapPiecesFirstFetched: 1,
    })

    for (const marked of markedValues) {
      expect(text).not.toContain(marked)
    }

    expect(text).not.toMatch(/\d{1,2}:\d{2}|T\d{2}/)
  })

  it('writes nothing at the moment a kept map piece is served (003 FR-009)', async () => {
    await asPhone('GET', `/v1/map/tiles/14/${String(markedPiece.x)}/5814`)

    expect(writeFiles).not.toHaveBeenCalled()
    expect(await readdir(dataDirectory)).toEqual([])
  })
})
