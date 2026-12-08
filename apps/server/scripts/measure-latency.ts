import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { maximumNearbyStops, SearchRadius } from '@nearby-departures/core'
import { createOjpClient } from '@nearby-departures/ojp'
import { z } from 'zod'
import { type AccessListSource, AccessListState } from '../src/accesses/accesses-file.ts'
import { buildApp } from '../src/app.ts'
import { createDeparturesService } from '../src/departures/departures-service.ts'
import { createQuotaGuard } from '../src/departures/quota-guard.ts'
import { createTileCache } from '../src/map/tile-cache.ts'
import { createTileRelay } from '../src/map/tile-relay.ts'
import { v1Routes } from '../src/routes/v1-routes.ts'
import { AtlasParseOutcome, parseAtlasCsv } from '../src/stop-index/atlas-parse.ts'
import { normaliseStopName, type StopIndex } from '../src/stop-index/stop-index.ts'

const noAccesses: AccessListSource = { current: () => ({ state: AccessListState.Absent }) }
const measuredServerRun = { version: '0.0.0', startedAt: new Date(0), accesses: noAccesses }

const providerLatencyMilliseconds = 350
const missSamples = 30
const hitSamples = 90
const cacheHitBudgetMilliseconds = 300
const tileHitSamples = 200
const tileHitBudgetMilliseconds = 10
const tileRouteBudgetMilliseconds = 25
const recordedTiles = join(import.meta.dirname, '..', '..', 'web', 'e2e', 'fixtures', 'map-tiles')
const streetLevelTile = /^14-(84\d\d)-(58\d\d)\.mvt$/
const tileRoute = '/v1/map/tiles/:z/:x/:y'
const providerCallBudgetMilliseconds = 1500
const accessToken = 'latency-measure-token-0123456789abcdef'
const recordedMorning = Date.parse('2026-11-19T07:40:00+01:00')
const startedAt = Date.now()
const recordingsDirectory = join(import.meta.dirname, '..', '..', '..', 'packages', 'ojp', 'test', 'fixtures')
const atlasSample = join(import.meta.dirname, '..', 'test', 'fixtures', 'atlas-sample.csv')
const nearbyRoute = '/v1/nearby'
const stopBoardRoute = '/v1/stops/:stopId/departures'

const positions = [
  { latitude: 46.2047, longitude: 6.143 },
  { latitude: 46.2097, longitude: 6.1424 },
  { latitude: 46.198, longitude: 6.1428 },
]
const recordedStopIds = ['ch:1:sloid:87387', 'ch:1:sloid:87057', 'ch:1:sloid:87907']

const logLineSchema = z.object({ route: z.string(), responseTime: z.number() })
const boardSchema = z.object({ departures: z.array(z.unknown()) })
const stopRefPattern = /<StopPlaceRef>([^<]+)<\/StopPlaceRef>/
const departuresFromPattern = /<DepArrTime>([^<]+)<\/DepArrTime>/
const numberOfResultsPattern = /<NumberOfResults>(\d+)<\/NumberOfResults>/
const stopEventResultPattern = /<StopEventResult>[\s\S]*?<\/StopEventResult>/g
const timetabledTimePattern = /<ServiceDeparture>\s*<TimetabledTime>([^<]+)</

interface Recording {
  stopId: string
  xml: string
}

function morningPeakRecordings(): Recording[] {
  return readdirSync(recordingsDirectory)
    .filter((name) => name.includes('-250__2026-11-19T0') && name.endsWith('.request.xml'))
    .sort()
    .map((name) => ({
      stopId: stopRefPattern.exec(readFileSync(join(recordingsDirectory, name), 'utf8'))?.[1] ?? '',
      xml: readFileSync(join(recordingsDirectory, name.replace('.request.xml', '.response.xml')), 'utf8'),
    }))
}

const recordings = morningPeakRecordings()
let providerCalls = 0

function recordingFor(stopId: string): string {
  const recorded = recordings.find((recording) => recording.stopId === stopId)
  if (recorded !== undefined) {
    return recorded.xml
  }

  const stopNumber = Number(/(\d+)$/.exec(stopId)?.[1] ?? 0)
  const borrowed = recordings[stopNumber % recordings.length]
  if (borrowed === undefined) {
    throw new Error('No morning-peak recording to replay')
  }

  return borrowed.xml
}

function pageOfRecording(xml: string, request: string): string {
  const departuresFrom = departuresFromPattern.exec(request)?.[1]
  const numberOfResults = numberOfResultsPattern.exec(request)?.[1]
  if (departuresFrom === undefined || numberOfResults === undefined) {
    throw new Error('The stop request carries no DepArrTime or NumberOfResults')
  }

  const results = [...xml.matchAll(stopEventResultPattern)]
  const first = results[0]
  const last = results.at(-1)
  if (first === undefined || last === undefined) {
    return xml
  }

  const from = Date.parse(departuresFrom)
  const kept = results
    .map((result) => result[0])
    .filter((result) => Date.parse(timetabledTimePattern.exec(result)?.[1] ?? '') >= from)
    .slice(0, Number(numberOfResults))
  return `${xml.slice(0, first.index)}${kept.join('')}${xml.slice(last.index + last[0].length)}`
}

async function replayingFetch(_input: string | URL | Request, init?: RequestInit): Promise<Response> {
  providerCalls += 1
  const request = typeof init?.body === 'string' ? init.body : ''
  const stopId = stopRefPattern.exec(request)?.[1]
  if (stopId === undefined) {
    throw new Error('The stop request carries no StopPlaceRef')
  }

  await new Promise((resolve) => setTimeout(resolve, providerLatencyMilliseconds))
  return new Response(pageOfRecording(recordingFor(stopId), request), {
    status: 200,
    headers: { 'content-type': 'application/xml', 'x-quota-remaining': '19000', 'x-ratelimit-remaining': '45' },
  })
}

function stopIndex(): StopIndex {
  const parsed = parseAtlasCsv(readFileSync(atlasSample, 'utf8'))
  if (parsed.outcome !== AtlasParseOutcome.Parsed) {
    throw new Error('The atlas sample does not parse')
  }

  return {
    stops: parsed.stops,
    normalisedNames: parsed.stops.map((stop) => normaliseStopName(stop.name)),
    platformsByStopId: new Map(),
    atlasStopCount: parsed.stops.length,
    loadedAt: Date.now(),
  }
}

const index = stopIndex()
const responseTimes = new Map<string, number[]>()

function takeResponseTimes(route: string): number[] {
  const times = responseTimes.get(route) ?? []
  responseTimes.set(route, [])
  return times
}

function responseTimesStream(): Writable {
  return new Writable({
    write(chunk: Buffer, _encoding, done) {
      for (const line of chunk.toString().split('\n')) {
        const parsed = logLineSchema.safeParse(line === '' ? undefined : JSON.parse(line))
        if (parsed.success) {
          responseTimes.set(parsed.data.route, [
            ...(responseTimes.get(parsed.data.route) ?? []),
            parsed.data.responseTime,
          ])
        }
      }

      done()
    },
  })
}

async function freshApp() {
  const store = { current: () => index }
  const departures = createDeparturesService({
    ojpClient: createOjpClient({ apiKey: 'unused', fetch: replayingFetch }),
    guard: createQuotaGuard(),
    now: () => recordedMorning + Date.now() - startedAt,
  })
  return buildApp({
    accessToken,
    ...measuredServerRun,
    stopIndex: store,
    v1Routes: v1Routes({ stopIndex: store, departures }),
    logStream: responseTimesStream(),
  })
}

type App = Awaited<ReturnType<typeof freshApp>>

const boardSizes: number[] = []

function departuresIn(payload: Buffer, encoding: string | undefined): number {
  const json = encoding === 'br' ? brotliDecompressSync(payload) : encoding === 'gzip' ? gunzipSync(payload) : payload
  return boardSchema.parse(JSON.parse(json.toString('utf8'))).departures.length
}

async function ask(app: App, request: { method: 'GET' | 'POST'; url: string; payload?: object }): Promise<void> {
  const response = await app.inject({
    ...request,
    headers: { authorization: `Bearer ${accessToken}`, 'accept-encoding': 'br, gzip' },
  })
  if (response.statusCode !== 200) {
    throw new Error(`Unexpected status ${String(response.statusCode)}`)
  }

  const encoding = response.headers['content-encoding']
  const departures = departuresIn(response.rawPayload, typeof encoding === 'string' ? encoding : undefined)
  if (departures === 0) {
    throw new Error(`${request.url} answered a board without departures`)
  }

  boardSizes.push(departures)
}

function askNearby(app: App, sample: number): Promise<void> {
  return ask(app, {
    method: 'POST',
    url: nearbyRoute,
    payload: {
      ...positions[sample % positions.length],
      radiusMeters: SearchRadius.Nearby,
      maxStops: maximumNearbyStops,
      hiddenModes: [],
    },
  })
}

function askStopBoard(app: App, sample: number): Promise<void> {
  const stopId = recordedStopIds[sample % recordedStopIds.length] ?? ''
  return ask(app, { method: 'GET', url: `/v1/stops/${encodeURIComponent(stopId)}/departures` })
}

function percentile(values: readonly number[], rank: number): number {
  const sorted = [...values].sort((first, second) => first - second)
  return sorted[Math.max(0, Math.ceil((rank / 100) * sorted.length) - 1)] ?? Number.NaN
}

function report(label: string, values: readonly number[], budget: number): boolean {
  const p95 = percentile(values, 95)
  const verdict = p95 <= budget ? 'within' : 'OVER'
  console.log(
    `${label}: ${String(values.length)} requests, p50 ${percentile(values, 50).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms (${verdict} the ${String(budget)} ms budget)`,
  )
  return p95 <= budget
}

async function measure(route: string, askRoute: (app: App, sample: number) => Promise<void>, label: string) {
  for (let sample = 0; sample < missSamples; sample += 1) {
    const app = await freshApp()
    await askRoute(app, sample)
    await app.close()
  }

  const misses = takeResponseTimes(route)

  const warm = await freshApp()
  for (let sample = 0; sample < positions.length; sample += 1) {
    await askRoute(warm, sample)
  }

  takeResponseTimes(route)
  const callsBeforeHits = providerCalls
  for (let sample = 0; sample < hitSamples; sample += 1) {
    await askRoute(warm, sample)
  }

  await warm.close()
  if (providerCalls !== callsBeforeHits) {
    throw new Error(`${label}: the provider was called during the cache hits`)
  }

  const hits = takeResponseTimes(route)

  return [
    report(`${label}, cache miss`, misses, providerCallBudgetMilliseconds),
    report(`${label}, cache hit`, hits, cacheHitBudgetMilliseconds),
  ]
}

async function measureTileHits(): Promise<boolean> {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-tile-latency-'))
  const cache = createTileCache({ dataDirectory })
  const tileRelay = createTileRelay({
    cache,
    fetch: () => Promise.reject(new Error('The tile replay never calls the network')),
    contact: undefined,
  })
  const tiles = readdirSync(recordedTiles).flatMap((name) => {
    const [, x, y] = streetLevelTile.exec(name) ?? []

    return x === undefined || y === undefined
      ? []
      : [{ zoom: 14, x: Number(x), y: Number(y), body: readFileSync(join(recordedTiles, name)) }]
  })
  const answeredBytes: number[] = []

  try {
    for (const tile of tiles) {
      await cache.store(tile, tile.body)
    }

    await cache.swept()
    const store = { current: () => index }
    const app = await buildApp({
      accessToken,
      ...measuredServerRun,
      stopIndex: store,
      v1Routes: v1Routes({
        stopIndex: store,
        departures: { departuresAt: () => Promise.reject(new Error('unused')) },
        tileRelay,
      }),
      logStream: responseTimesStream(),
    })

    for (let sample = 0; sample < tileHitSamples; sample += 1) {
      const tile = tiles[sample % tiles.length]
      const response = await app.inject({
        method: 'GET',
        url: `/v1/map/tiles/14/${String(tile?.x)}/${String(tile?.y)}`,
        headers: { authorization: `Bearer ${accessToken}`, 'accept-encoding': 'br, gzip' },
      })

      if (response.statusCode !== 200 || response.headers['content-encoding'] !== 'gzip') {
        throw new Error(`Unexpected tile answer ${String(response.statusCode)}`)
      }

      answeredBytes.push(response.rawPayload.byteLength)
    }

    await app.close()
    const relayTimes: number[] = []

    for (let sample = 0; sample < tileHitSamples; sample += 1) {
      const tile = tiles[sample % tiles.length]
      const askedAt = performance.now()

      if (tile !== undefined) {
        await tileRelay.tile(tile)
      }

      relayTimes.push(performance.now() - askedAt)
    }

    console.log(
      `Map tile replay: the ${String(tiles.length)} recorded zoom-14 tiles around Geneva from a temporary cache, ${String(Math.min(...answeredBytes))} to ${String(Math.max(...answeredBytes))} bytes as gzip`,
    )

    const relayWithinBudget = report('Map tile, cache hit, the relay alone', relayTimes, tileHitBudgetMilliseconds)
    const routeWithinBudget = report(
      'Map tile, cache hit, through the route of this harness',
      takeResponseTimes(tileRoute),
      tileRouteBudgetMilliseconds,
    )

    return relayWithinBudget && routeWithinBudget
  } finally {
    await rm(dataDirectory, { recursive: true, force: true })
  }
}

console.log(
  `Fake provider latency: ${String(providerLatencyMilliseconds)} ms per stop call; each call answers its stop's 250-result recording of 2026-11-19 from DepArrTime, cut to NumberOfResults (80, then 170 when the first page does not reach the hour), replayed at 07:40`,
)
const verdicts = [
  ...(await measure(nearbyRoute, askNearby, 'Nearby board')),
  ...(await measure(stopBoardRoute, askStopBoard, 'Stop board')),
  await measureTileHits(),
]
console.log(`Departures per board: ${String(Math.min(...boardSizes))} to ${String(Math.max(...boardSizes))}`)
if (verdicts.includes(false)) {
  process.exit(1)
}
