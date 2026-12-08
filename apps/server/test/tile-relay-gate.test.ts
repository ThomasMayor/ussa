import { createServer, type IncomingHttpHeaders } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import { tileSetName } from '../src/map/tile-cache.ts'
import { GateAdmission, type UpstreamGate } from '../src/map/upstream-gate.ts'
import { TileAnswerKind } from '../src/map/tile-relay.ts'
import {
  answering,
  belAir,
  contact,
  day,
  decoded,
  type FetchFunction,
  minute,
  northOfBelAir,
  second,
  tileBody,
  tileRelayHarness,
} from './support/tile-relay.ts'
import { TotalKind } from '../src/totals/totals.ts'

const harness = tileRelayHarness()

describe('the tile relay behind its gate (research R4)', () => {
  it('pauses every call to OpenStreetMap for 15 seconds after a failure, then lets one probe', async () => {
    const upstream = vi
      .fn<FetchFunction>()
      .mockResolvedValueOnce(new Response('down', { status: 503 }))
      .mockImplementation(() => Promise.resolve(new Response(tileBody)))
    const tiles = harness.relayWith(upstream)

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await vi.advanceTimersByTimeAsync(15 * second - 1)
    await expect(tiles.tile(northOfBelAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    expect(upstream).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    expect(decoded(await tiles.tile(northOfBelAir))?.equals(tileBody)).toBe(true)
    expect(upstream).toHaveBeenCalledTimes(3)
  })

  it('makes the other tiles wait for the verdict of the probe, and downloads them when it succeeds', async () => {
    let arrive: (response: Response) => void = () => undefined
    const upstream = vi
      .fn<FetchFunction>()
      .mockResolvedValueOnce(new Response('down', { status: 503 }))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            arrive = resolve
          }),
      )
      .mockImplementation(() => Promise.resolve(new Response(tileBody)))
    const tiles = harness.relayWith(upstream)
    await tiles.tile(belAir)
    await vi.advanceTimersByTimeAsync(15 * second)

    const probing = tiles.tile(belAir)
    const waiting = tiles.tile(northOfBelAir)
    await vi.advanceTimersByTimeAsync(second)
    expect(upstream).toHaveBeenCalledTimes(2)

    arrive(new Response(tileBody))

    expect(decoded(await probing)?.equals(tileBody)).toBe(true)
    expect(decoded(await waiting)?.equals(tileBody)).toBe(true)
    expect(upstream).toHaveBeenCalledTimes(3)
  })

  it('answers the waiting tiles "unavailable", with no call, when the probe fails; the pause is then one minute', async () => {
    const upstream = vi.fn<FetchFunction>(() => Promise.resolve(new Response('down', { status: 502 })))
    const tiles = harness.relayWith(upstream)
    await tiles.tile(belAir)
    await vi.advanceTimersByTimeAsync(15 * second)

    const [probed, waited] = await Promise.all([tiles.tile(belAir), tiles.tile(northOfBelAir)])

    expect([probed.kind, waited.kind]).toEqual([TileAnswerKind.Unavailable, TileAnswerKind.Unavailable])
    expect(upstream).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(minute - 1)
    await tiles.tile(belAir)
    expect(upstream).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    await tiles.tile(belAir)
    expect(upstream).toHaveBeenCalledTimes(3)
  })

  it('answers "unavailable" rather than wait for ever when the gate says to wait and no probe is running', async () => {
    const upstream = answering(tileBody)
    const waitingGate: UpstreamGate = {
      admit: () => ({ admission: GateAdmission.Wait, episode: 0 }),
      isClosed: () => false,
      succeeded: () => undefined,
      failed: () => false,
    }
    const tiles = harness.relayOf({ cache: harness.cache, fetch: upstream, contact, gate: waitingGate })

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('never leaves the gate waiting when the probe throws', async () => {
    const upstream = vi
      .fn<FetchFunction>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockImplementationOnce(() => {
        throw new Error('getaddrinfo ENOTFOUND vector.openstreetmap.org')
      })
      .mockImplementation(() => Promise.resolve(new Response(tileBody)))
    const tiles = harness.relayWith(upstream)
    await tiles.tile(belAir)
    await vi.advanceTimersByTimeAsync(15 * second)

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await vi.advanceTimersByTimeAsync(minute)

    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    expect(harness.problems.join(' ')).not.toMatch(/openstreetmap|ENOTFOUND|8471/)
  })

  it('pauses for 5 minutes when OpenStreetMap refuses, and follows a numeric Retry-After', async () => {
    const forbidding = answering('Forbidden', { status: 403 })
    const refusing = harness.relayWith(forbidding)
    await refusing.tile(belAir)

    await vi.advanceTimersByTimeAsync(5 * minute - 1)
    await refusing.tile(belAir)
    expect(forbidding).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await refusing.tile(belAir)
    expect(forbidding).toHaveBeenCalledTimes(2)
    await refusing.settled()

    const upstream = answering('Slow down', { status: 429, headers: { 'retry-after': '120' } })
    const limited = harness.relayWith(upstream)
    await limited.tile(belAir)
    await vi.advanceTimersByTimeAsync(2 * minute - 1)
    await limited.tile(belAir)
    expect(upstream).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await limited.tile(belAir)
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('counts the failures of one view once: the next pause is one minute, not five', async () => {
    const upstream = vi.fn<FetchFunction>(() => Promise.resolve(new Response('down', { status: 503 })))
    const tiles = harness.relayWith(upstream)

    await Promise.all([tiles.tile(belAir), tiles.tile(northOfBelAir), tiles.tile({ zoom: 14, x: 8472, y: 5815 })])
    expect(upstream).toHaveBeenCalledTimes(3)

    await vi.advanceTimersByTimeAsync(15 * second)
    await tiles.tile(belAir)
    expect(upstream).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(minute)
    await tiles.tile(belAir)
    expect(upstream).toHaveBeenCalledTimes(5)
  })

  it('says what went wrong in fixed words, never with a tile, an address or a file path', async () => {
    const tiles = harness.relayWith(answering('down', { status: 503 }))
    await tiles.tile(belAir)
    harness.cache.refusesWrites = true
    await vi.advanceTimersByTimeAsync(15 * second)
    const storing = harness.relayWith(answering(tileBody))
    await storing.tile(northOfBelAir)
    await vi.advanceTimersByTimeAsync(15 * second)
    const refused = harness.relayWith(answering('no', { status: 403 }))
    await refused.tile(northOfBelAir)

    expect(harness.problems).toEqual([
      'OpenStreetMap could not be reached',
      'a map tile could not be stored',
      'OpenStreetMap refused the request',
    ])
  })
})

describe('the tile relay behind its gate counts the requests it sends (004 data-model "Totals")', () => {
  it('counts the probe once, and neither kind for a piece that waited behind a probe that failed', async () => {
    const upstream = vi.fn<FetchFunction>(() => Promise.resolve(new Response('down', { status: 502 })))
    const tiles = harness.relayWith(upstream)
    await tiles.tile(belAir)
    await vi.advanceTimersByTimeAsync(15 * second)

    await Promise.all([tiles.tile(belAir), tiles.tile(northOfBelAir)])

    expect(upstream).toHaveBeenCalledTimes(2)
    expect(harness.totals.counted).toEqual([TotalKind.MapPiecesFirstFetched, TotalKind.MapPiecesFirstFetched])
  })

  it('counts nothing for a piece refused by a closed gate', async () => {
    const tiles = harness.relayWith(answering('down', { status: 503 }))
    await tiles.tile(belAir)

    await tiles.tile(northOfBelAir)

    expect(harness.totals.counted).toEqual([TotalKind.MapPiecesFirstFetched])
  })

  it('counts nothing for a piece told to wait with no probe running', async () => {
    const waitingGate: UpstreamGate = {
      admit: () => ({ admission: GateAdmission.Wait, episode: 0 }),
      isClosed: () => false,
      succeeded: () => undefined,
      failed: () => false,
    }
    const tiles = harness.relayOf({
      cache: harness.cache,
      fetch: answering(tileBody),
      contact,
      gate: waitingGate,
      totals: harness.totals,
    })

    await tiles.tile(belAir)

    expect(harness.totals.counted).toEqual([])
  })
})

describe('the tile relay on the wire (research R4: only the wire shows what the HTTP client adds)', () => {
  it('asks with our User-Agent and no conditional or no-cache header', async () => {
    vi.useRealTimers()
    const seen: { url?: string; method?: string; headers: IncomingHttpHeaders }[] = []
    const upstream = createServer((request, response) => {
      seen.push({
        ...(request.url === undefined ? {} : { url: request.url }),
        ...(request.method === undefined ? {} : { method: request.method }),
        headers: request.headers,
      })
      response.writeHead(200, { 'content-type': 'application/vnd.mapbox-vector-tile', etag: '"abc"' })
      response.end(tileBody)
    })
    await new Promise<void>((resolve) => {
      upstream.listen(0, '127.0.0.1', resolve)
    })
    const address = upstream.address()

    if (address === null || typeof address === 'string') {
      throw new Error('The local upstream has no port')
    }

    const { port } = address

    try {
      const tiles = harness.relayOf({
        cache: harness.cache,
        fetch,
        contact,
        origin: `http://127.0.0.1:${String(port)}`,
      })
      harness.cache.put(northOfBelAir, tileBody, Date.now() - 31 * day)

      const fresh = await tiles.tile(belAir)
      await tiles.tile(northOfBelAir)
      await tiles.settled()

      expect(decoded(fresh)?.equals(tileBody)).toBe(true)
      expect(seen.map(({ url }) => url).sort()).toEqual([
        `/${tileSetName}/14/8471/5814.mvt`,
        `/${tileSetName}/14/8471/5815.mvt`,
      ])

      for (const request of seen) {
        expect(request.method).toBe('GET')
        expect(request.headers['user-agent']).toBe('nearby-departures (+carte@example.ch)')
        expect(request.headers['if-none-match']).toBeUndefined()
        expect(request.headers['if-modified-since']).toBeUndefined()
        expect(request.headers['cache-control']).toBeUndefined()
        expect(request.headers.pragma).toBeUndefined()
        expect(request.headers.cookie).toBeUndefined()
        expect(request.headers.authorization).toBeUndefined()
      }
    } finally {
      await new Promise((resolve) => upstream.close(resolve))
    }
  })
})
