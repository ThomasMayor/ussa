import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { isTileStale, type TileCache, tileSetName } from '../src/map/tile-cache.ts'
import { isWellFramedVectorTile, type TileAnswer, TileAnswerKind, upstreamTilesOrigin } from '../src/map/tile-relay.ts'
import {
  answering,
  belAir,
  contact,
  day,
  decoded,
  type FetchFunction,
  hanging,
  keyOf,
  memoryCache,
  newerBody,
  northOfBelAir,
  second,
  tileBody,
  tileRelayHarness,
} from './support/tile-relay.ts'
import { TotalKind } from '../src/totals/totals.ts'

const harness = tileRelayHarness()

describe('isWellFramedVectorTile (research R4: only a real tile enters the cache)', () => {
  it('takes a tile made of whole layers, ending exactly at its end', () => {
    expect(isWellFramedVectorTile(tileBody)).toBe(true)
    expect(isWellFramedVectorTile(Buffer.from([0x1a, 0x00]))).toBe(true)
    expect(isWellFramedVectorTile(Buffer.concat([Buffer.from([0x1a, 0xac, 0x02]), Buffer.alloc(300)]))).toBe(true)
  })

  it.each([
    ['an HTML page', Buffer.from('<!doctype html><title>Blocked</title>')],
    ['a JSON error', Buffer.from('{"error":"too many requests"}')],
    ['a truncated tile', Buffer.from([0x1a, 0x05, 0x01, 0x02])],
    ['a tile with bytes after its last layer', Buffer.from([0x1a, 0x01, 0x09, 0x00])],
    ['a layer without its length', Buffer.from([0x1a])],
    ['a field that is not a layer, though its length fits', Buffer.from([0x0a, 0x01, 0x09])],
    ['a layer followed by a field that is not a layer', Buffer.from([0x1a, 0x01, 0x09, 0x12, 0x01, 0x09])],
    ['a length that never ends', Buffer.from([0x1a, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])],
    ['a gzip file', gzipSync(tileBody)],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s', (_what, body) => {
    expect(isWellFramedVectorTile(body)).toBe(false)
  })
})

describe('the tiles recorded from OpenStreetMap on 2026-12-01 (T041: the framing rule, the size guard, the empty tile)', () => {
  const recordedDirectory = join(import.meta.dirname, '..', '..', 'web', 'e2e', 'fixtures', 'map-tiles')

  async function recordedTiles(): Promise<{ name: string; body: Buffer }[]> {
    const names = (await readdir(recordedDirectory)).filter((name) => name.endsWith('.mvt'))

    return Promise.all(names.map(async (name) => ({ name, body: await readFile(join(recordedDirectory, name)) })))
  }

  it('finds every recorded tile well framed, zooms 9 to 14', async () => {
    const tiles = await recordedTiles()

    expect(tiles).toHaveLength(19)
    expect(tiles.filter(({ body }) => !isWellFramedVectorTile(body)).map(({ name }) => name)).toEqual([])
    expect(new Set(tiles.map(({ name }) => name.split('-')[0]))).toEqual(new Set(['9', '10', '11', '12', '13', '14']))
  })

  it('refuses a recorded tile cut short or followed by a byte', async () => {
    const [tile] = await recordedTiles()

    expect(tile).toBeDefined()
    expect(isWellFramedVectorTile(tile?.body.subarray(0, -1) ?? Buffer.alloc(0))).toBe(false)
    expect(isWellFramedVectorTile(Buffer.concat([tile?.body ?? Buffer.alloc(0), Buffer.from([0])]))).toBe(false)
  })

  it('keeps the largest recorded tile far under its size guard, and relays it with the default guard', async () => {
    const [largest] = (await recordedTiles()).sort((first, second) => second.body.byteLength - first.body.byteLength)
    const tiles = harness.relayOf({ cache: harness.cache, fetch: answering(largest?.body ?? ''), contact })

    expect(largest?.body.byteLength).toBeGreaterThan(400_000)
    expect((largest?.body.byteLength ?? 0) * 10).toBeLessThan(8 * 1024 * 1024)
    expect(decoded(await tiles.tile(belAir))?.equals(largest?.body ?? Buffer.alloc(0))).toBe(true)
  })

  it('relays the tile of the open sea as a tile: it holds an ocean layer, it is not an empty answer', async () => {
    const openSea = await readFile(join(recordedDirectory, '14-6000-6000.mvt'))
    const tiles = harness.relayOf({ cache: memoryCache(), fetch: answering(openSea), contact })

    const answer = await tiles.tile(belAir)

    expect(openSea.byteLength).toBe(35)
    expect(openSea.includes('ocean')).toBe(true)
    expect(decoded(answer)?.equals(openSea)).toBe(true)
  })
})

describe('the tile relay, disk first (data-model TileAnswer, research R4)', () => {
  it('answers a cached tile from the cache, with no call to OpenStreetMap', async () => {
    harness.cache.put(belAir, tileBody, Date.now() - 12 * day)
    const upstream = answering(newerBody)

    const answer = await harness.relayWith(upstream).tile(belAir)

    expect(decoded(answer)?.equals(tileBody)).toBe(true)
    expect(upstream).not.toHaveBeenCalled()
    expect(isTileStale(Date.now() - 12 * day, Date.now())).toBe(false)
  })

  it('answers a stale tile at once all the same, and that request starts one download that replaces it', async () => {
    harness.cache.put(belAir, tileBody, Date.now() - 30 * day)
    const upstream = answering(newerBody)
    const tiles = harness.relayWith(upstream)

    const [first, second] = await Promise.all([tiles.tile(belAir), tiles.tile(belAir)])
    await tiles.settled()

    expect(decoded(first)?.equals(tileBody)).toBe(true)
    expect(decoded(second)?.equals(tileBody)).toBe(true)
    expect(upstream).toHaveBeenCalledTimes(1)
    expect(decoded(await tiles.tile(belAir))?.equals(newerBody)).toBe(true)
    expect(harness.cache.copies.get(keyOf(belAir))?.fetchedAt).toBe(Date.now())
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('keeps the stale copy as it is when its download fails', async () => {
    const fetchedAt = Date.now() - 45 * day
    harness.cache.put(belAir, tileBody, fetchedAt)
    const tiles = harness.relayWith(answering('down', { status: 503 }))

    await tiles.tile(belAir)
    await tiles.settled()

    expect(harness.cache.copies.get(keyOf(belAir))?.fetchedAt).toBe(fetchedAt)
    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
  })

  it('downloads a tile never seen from the one address, with the contact, and keeps it', async () => {
    const upstream = answering(tileBody)
    const tiles = harness.relayWith(upstream)

    const answer = await tiles.tile(belAir)
    const [url, init] = upstream.mock.calls[0] ?? []

    expect(upstreamTilesOrigin).toBe('https://vector.openstreetmap.org')
    expect(url).toBe(`https://vector.openstreetmap.org/${tileSetName}/14/8471/5815.mvt`)
    expect(init?.method ?? 'GET').toBe('GET')
    expect([...new Headers(init?.headers).entries()]).toEqual([['user-agent', 'nearby-departures (+carte@example.ch)']])
    expect(init?.body).toBeUndefined()
    expect(decoded(answer)?.equals(tileBody)).toBe(true)
    expect(
      harness.cache.copies
        .get(keyOf(belAir))
        ?.body.equals(answer.kind === TileAnswerKind.Tile ? answer.body : tileBody),
    ).toBe(true)
    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('shares one download between the requests for one tile', async () => {
    const upstream = answering(tileBody)
    const tiles = harness.relayWith(upstream)

    const answers = await Promise.all([tiles.tile(belAir), tiles.tile(belAir), tiles.tile(belAir)])

    expect(answers.map((answer) => answer.kind)).toEqual([
      TileAnswerKind.Tile,
      TileAnswerKind.Tile,
      TileAnswerKind.Tile,
    ])
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('answers "unavailable" after 5 seconds, lets the download run, and keeps it for the next view', async () => {
    let arrive: (response: Response) => void = () => undefined
    const upstream = vi.fn<FetchFunction>(
      () =>
        new Promise((resolve) => {
          arrive = resolve
        }),
    )
    const tiles = harness.relayWith(upstream)
    let answer: TileAnswer | undefined
    void tiles.tile(belAir).then((given) => {
      answer = given
    })

    await vi.advanceTimersByTimeAsync(5 * second - 1)
    expect(answer).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(answer).toEqual({ kind: TileAnswerKind.Unavailable })

    await vi.advanceTimersByTimeAsync(8 * second)
    arrive(new Response(tileBody))
    await tiles.settled()

    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('gives a download up after 15 seconds, and keeps nothing of it', async () => {
    const upstream = hanging()
    const tiles = harness.relayWith(upstream)
    const answering5s = tiles.tile(belAir)

    await vi.advanceTimersByTimeAsync(5 * second)
    await expect(answering5s).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await vi.advanceTimersByTimeAsync(10 * second - 1)
    expect(upstream.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await tiles.settled()

    expect(upstream.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    expect(harness.cache.copies.size).toBe(0)
  })

  it('answers "unavailable" at once past 16 downloads at a time, without a queue', async () => {
    const upstream = hanging()
    const tiles = harness.relayWith(upstream)
    const sixteen = Array.from({ length: 16 }, (_, x) => tiles.tile({ zoom: 14, x: 8400 + x, y: 5815 }))

    await vi.advanceTimersByTimeAsync(0)
    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    expect(upstream).toHaveBeenCalledTimes(16)

    await vi.advanceTimersByTimeAsync(15 * second)
    await Promise.all(sixteen)
  })

  it.each([
    ['an HTML page', '<!doctype html><title>Blocked</title>'],
    ['a truncated tile', Buffer.from([0x1a, 0x05, 0x01, 0x02])],
    ['an empty body (owner decision of 2026-12-01)', ''],
  ])('keeps nothing of %s answered with a success, and counts it as a failure', async (_what, body) => {
    const upstream = answering(body)
    const tiles = harness.relayWith(upstream)

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await expect(tiles.tile(northOfBelAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })

    expect(harness.cache.copies.size).toBe(0)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('refuses a tile larger than its size guard', async () => {
    const tiles = harness.relayOf({
      cache: harness.cache,
      fetch: answering(Buffer.concat([Buffer.from([0x1a, 0xac, 0x02]), Buffer.alloc(300)])),
      contact,
      maximumTileBytes: 200,
    })

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    expect(harness.cache.copies.size).toBe(0)
  })

  it('gives the rider the tile even when the cache cannot keep it, and counts that as a failure', async () => {
    harness.cache.refusesWrites = true
    const upstream = answering(tileBody)
    const tiles = harness.relayWith(upstream)

    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    await expect(tiles.tile(northOfBelAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('answers "unavailable" and counts a failure when the cache throws while it keeps a tile', async () => {
    const upstream = answering(tileBody)
    const tiles = harness.relayOf({
      cache: { ...harness.cache, store: () => Promise.reject(new Error('ENOSPC: no space left on device')) },
      fetch: upstream,
      contact,
      onProblem: (problem) => harness.problems.push(problem),
    })

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await expect(tiles.tile(northOfBelAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })

    expect(upstream).toHaveBeenCalledTimes(1)
    expect(harness.problems).toEqual(['a map tile could not be stored'])
  })

  it('follows a redirect to another https:// address of the source (004 security checklist CHK024)', async () => {
    const upstream = vi.fn<FetchFunction>((url) =>
      Promise.resolve(
        typeof url === 'string' && url.startsWith('https://vector.openstreetmap.org/')
          ? new Response(null, { status: 302, headers: { location: 'https://tiles.example.test/14/8471/5815.mvt' } })
          : new Response(tileBody),
      ),
    )
    const tiles = harness.relayWith(upstream)

    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    expect(upstream.mock.calls.map(([, init]) => init?.redirect)).toEqual(['manual', 'manual'])
  })

  it('counts a redirect that leaves HTTPS as a failure of the source, keeps nothing and asks nothing of it (004 security checklist CHK024)', async () => {
    const upstream = answering(new Uint8Array(), {
      status: 302,
      headers: { location: 'http://tiles.example.test/14/8471/5815.mvt' },
    })
    const tiles = harness.relayWith(upstream)

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await expect(tiles.tile(northOfBelAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })

    expect(upstream).toHaveBeenCalledTimes(1)
    expect(harness.cache.copies.size).toBe(0)
  })

  it('makes no call at all without a contact, and still serves what the cache holds, stale or not', async () => {
    harness.cache.put(belAir, tileBody, Date.now() - 90 * day)
    const upstream = answering(newerBody)
    const tiles = harness.relayWith(upstream, false)

    expect(decoded(await tiles.tile(belAir))?.equals(tileBody)).toBe(true)
    await expect(tiles.tile(northOfBelAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await tiles.settled()

    expect(upstream).not.toHaveBeenCalled()
  })

  it('never rejects, whatever the cache or the network throws', async () => {
    const failingCache: TileCache = {
      read: () => Promise.reject(new Error('EACCES: permission denied, open /data/map-tiles/14-8471-5815.mvt.gz')),
      store: () => Promise.reject(new Error('ENOSPC: no space left on device, write /data/map-tiles/x.tmp')),
      swept: () => Promise.resolve(),
    }
    const tiles = harness.relayOf({
      cache: failingCache,
      fetch: answering(tileBody),
      contact,
      onProblem: (problem) => harness.problems.push(problem),
    })

    await expect(tiles.tile(belAir)).resolves.toEqual({ kind: TileAnswerKind.Unavailable })
    await tiles.settled()

    expect(harness.problems.join(' ')).not.toMatch(/map-tiles|8471|openstreetmap|EACCES|ENOSPC|\//)
  })
})

describe('the tile relay counts (004 data-model "Totals", FR-028a)', () => {
  it('counts MapPiecesFromDisk for a fresh piece, and asks nothing', async () => {
    harness.cache.put(belAir, tileBody, Date.now() - day)
    const tiles = harness.relayWith(answering(newerBody))

    await tiles.tile(belAir)
    await tiles.settled()

    expect(harness.totals.counted).toEqual([TotalKind.MapPiecesFromDisk])
  })

  it('counts MapPiecesFromDisk and one MapPiecesRefreshed for a stale piece', async () => {
    harness.cache.put(belAir, tileBody, Date.now() - 45 * day)
    const tiles = harness.relayWith(answering(newerBody))

    await tiles.tile(belAir)
    await tiles.settled()

    expect(harness.totals.counted).toEqual([TotalKind.MapPiecesFromDisk, TotalKind.MapPiecesRefreshed])
  })

  it('counts one MapPiecesRefreshed when the refresh of a stale piece fails', async () => {
    harness.cache.put(belAir, tileBody, Date.now() - 45 * day)
    const tiles = harness.relayWith(answering('down', { status: 503 }))

    await tiles.tile(belAir)
    await tiles.settled()

    expect(harness.totals.countOf(TotalKind.MapPiecesRefreshed)).toBe(1)
  })

  it('counts one MapPiecesFirstFetched for a piece with no copy, two riders waiting for it included', async () => {
    const tiles = harness.relayWith(answering(tileBody))

    await Promise.all([tiles.tile(belAir), tiles.tile(belAir)])

    expect(harness.totals.counted).toEqual([TotalKind.MapPiecesFirstFetched])
  })

  it('counts a MapPiecesFirstFetched for a download that fails', async () => {
    const tiles = harness.relayWith(answering('down', { status: 503 }))

    await tiles.tile(belAir)

    expect(harness.totals.counted).toEqual([TotalKind.MapPiecesFirstFetched])
  })

  it('counts nothing when it asks nothing: no contact', async () => {
    const tiles = harness.relayWith(answering(tileBody), false)

    await tiles.tile(belAir)

    expect(harness.totals.counted).toEqual([])
  })
})
