import { randomBytes } from 'node:crypto'
import { utimesSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTileCache,
  isTileStale,
  mapTileFreshDays,
  mapTileKeptDays,
  removeTileFileIfUnchanged,
  type TileCache,
  tileSetName,
} from '../src/map/tile-cache.ts'

const day = 24 * 60 * 60_000
const belAir = { zoom: 14, x: 8471, y: 5815 }
const northOfBelAir = { zoom: 14, x: 8471, y: 5814 }
const tileBody = Buffer.from([0x1a, 0x03, 0x01, 0x02, 0x03])

let dataDirectory: string
let folder: string

function fileOf(tile: { zoom: number; x: number; y: number }): string {
  return join(folder, `${String(tile.zoom)}-${String(tile.x)}-${String(tile.y)}.mvt.gz`)
}

async function timesOf(path: string): Promise<number[]> {
  const { atimeMs, mtimeMs, ctimeMs } = await stat(path)

  return [atimeMs, mtimeMs, ctimeMs]
}

async function fetchedDaysAgo(tile: { zoom: number; x: number; y: number }, days: number): Promise<void> {
  const fetchedAt = new Date(Date.now() - days * day)

  await utimes(fileOf(tile), fetchedAt, fetchedAt)
}

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-tile-cache-'))
  folder = join(dataDirectory, 'map-tiles', tileSetName)
})

afterEach(async () => {
  await chmod(folder, 0o700).catch(() => undefined)
  await rm(dataDirectory, { recursive: true, force: true })
})

describe('the tile cache on disk (data-model TileCacheEntry, research R4: disk first)', () => {
  it('keeps one gzip file per tile in one flat folder, and nothing else', async () => {
    const cache = createTileCache({ dataDirectory })
    const stored = await cache.store(belAir, tileBody)
    await cache.store(northOfBelAir, tileBody)
    await cache.swept()

    expect(tileSetName).toBe('shortbread_v1')
    expect(stored.kept).toBe(true)
    expect((await readdir(folder)).sort()).toEqual(['14-8471-5814.mvt.gz', '14-8471-5815.mvt.gz'])
    expect(await readdir(join(dataDirectory, 'map-tiles'))).toEqual([tileSetName])
    expect((await readFile(fileOf(belAir))).equals(stored.body)).toBe(true)
    expect(gunzipSync(stored.body).equals(tileBody)).toBe(true)
  })

  it('reads the bytes the phone receives and the fetch time, which is the date of the file', async () => {
    const cache = createTileCache({ dataDirectory })
    const stored = await cache.store(belAir, tileBody)
    await fetchedDaysAgo(belAir, 12)
    const read = await cache.read(belAir)

    expect(read?.body.equals(stored.body)).toBe(true)
    expect(read?.fetchedAt).toBe((await stat(fileOf(belAir))).mtimeMs)
    expect(Date.now() - (read?.fetchedAt ?? 0)).toBeGreaterThan(11 * day)
    expect(Object.keys(read ?? {}).sort()).toEqual(['body', 'fetchedAt'])
  })

  it('writes nothing when a cached tile is served: the times of the file and of the folder stay as they were (FR-009)', async () => {
    const cache = createTileCache({ dataDirectory })
    await cache.store(belAir, tileBody)
    await cache.swept()
    await utimes(fileOf(belAir), new Date(Date.now() - 40 * day), new Date(Date.now() - 35 * day))
    const fileBefore = await timesOf(fileOf(belAir))
    const folderBefore = await timesOf(folder)

    await cache.read(belAir)
    await cache.read(belAir)

    expect(await timesOf(fileOf(belAir))).toEqual(fileBefore)
    expect(await timesOf(folder)).toEqual(folderBefore)
    expect(await readdir(folder)).toEqual(['14-8471-5815.mvt.gz'])
  })

  it('has no copy of a tile never fetched', async () => {
    const cache = createTileCache({ dataDirectory })

    await expect(cache.read(belAir)).resolves.toBeUndefined()
    await cache.store(belAir, tileBody)
    await expect(cache.read(northOfBelAir)).resolves.toBeUndefined()
  })

  it('treats a file that is not a gzip file, an empty file or one it cannot read as no copy', async () => {
    const cache = createTileCache({ dataDirectory })
    await mkdir(folder, { recursive: true })

    await writeFile(fileOf(belAir), tileBody)
    await expect(cache.read(belAir)).resolves.toBeUndefined()

    await writeFile(fileOf(belAir), '')
    await expect(cache.read(belAir)).resolves.toBeUndefined()

    await writeFile(fileOf(belAir), gzipSync(tileBody))
    await chmod(fileOf(belAir), 0o000)
    await expect(cache.read(belAir)).resolves.toBeUndefined()

    await mkdir(fileOf(northOfBelAir))
    await expect(cache.read(northOfBelAir)).resolves.toBeUndefined()
  })

  it('replaces the copy of a tile fetched again, under the same name, and renews its date', async () => {
    const cache = createTileCache({ dataDirectory })
    await cache.store(belAir, tileBody)
    await fetchedDaysAgo(belAir, 31)
    const newer = Buffer.from([0x1a, 0x02, 0x07, 0x08])

    const stored = await cache.store(belAir, newer)
    await cache.swept()

    expect(stored.kept).toBe(true)
    expect(gunzipSync(await readFile(fileOf(belAir))).equals(newer)).toBe(true)
    expect(Date.now() - ((await cache.read(belAir))?.fetchedAt ?? 0)).toBeLessThan(day)
    expect(await readdir(folder)).toEqual(['14-8471-5815.mvt.gz'])
  })

  it('says a tile was not kept when the folder cannot be written, gives the bytes all the same, and never throws', async () => {
    await writeFile(join(dataDirectory, 'map-tiles'), 'a file where the folder should be')
    const cache = createTileCache({ dataDirectory })
    const stored = await cache.store(belAir, tileBody)

    expect(stored.kept).toBe(false)
    expect(gunzipSync(stored.body).equals(tileBody)).toBe(true)
    expect(Object.keys(stored).sort()).toEqual(['body', 'kept'])
    await expect(cache.read(belAir)).resolves.toBeUndefined()
    await expect(cache.swept()).resolves.toBeUndefined()
  })
})

describe('isTileStale (research R4: one clock, now minus the fetch time; 30 days, owner decision)', () => {
  const now = Date.parse('2026-12-01T08:00:00+01:00')

  it('is fresh for 30 days and stale from then on', () => {
    expect(mapTileFreshDays).toBe(30)
    expect(isTileStale(now, now)).toBe(false)
    expect(isTileStale(now - 30 * day + 1, now)).toBe(false)
    expect(isTileStale(now - 30 * day, now)).toBe(true)
    expect(isTileStale(now - 400 * day, now)).toBe(true)
  })

  it('is stale for a fetch time in the future, after a clock jump', () => {
    expect(isTileStale(now + 1, now)).toBe(true)
    expect(isTileStale(now + 30 * day, now)).toBe(true)
  })
})

describe('the size sweep of the tile cache (research R4: eviction, the plan’s Complexity Tracking)', () => {
  const sweepLimits = { maximumBytes: 5000, sweepToBytes: 3000 }

  function tile(x: number) {
    return { zoom: 14, x, y: 5815 }
  }

  async function storeAged(cache: TileCache, x: number, daysAgo: number): Promise<number> {
    const stored = await cache.store(tile(x), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)]))
    await cache.swept()
    await fetchedDaysAgo(tile(x), daysAgo)

    return stored.body.byteLength
  }

  async function keptTiles(): Promise<number[]> {
    return (await readdir(folder)).map((name) => Number(name.split('-')[1])).sort((first, second) => first - second)
  }

  it('leaves every tile while the folder is under its cap', async () => {
    const cache = createTileCache({ dataDirectory, ...sweepLimits })

    for (const x of [1, 2, 3, 4]) {
      await storeAged(cache, x, 40 - x)
    }

    expect(await keptTiles()).toEqual([1, 2, 3, 4])
  })

  it('removes the oldest fetched tiles, down to its target, when a write takes the folder above the cap', async () => {
    const cache = createTileCache({ dataDirectory, ...sweepLimits })
    const bytes = await storeAged(cache, 1, 10)

    for (const [x, daysAgo] of [
      [2, 40],
      [3, 5],
      [4, 30],
    ] as const) {
      await storeAged(cache, x, daysAgo)
    }

    await cache.store(tile(5), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)]))
    await cache.swept()

    expect(bytes).toBeGreaterThan(1000)
    expect(bytes * 4).toBeLessThanOrEqual(sweepLimits.maximumBytes)
    expect(bytes * 5).toBeGreaterThan(sweepLimits.maximumBytes)
    expect(await keptTiles()).toEqual([3, 5])
  })

  it('counts what the folder already holds after the first write of the process', async () => {
    const earlier = createTileCache({ dataDirectory, maximumBytes: 1_000_000, sweepToBytes: 900_000 })

    for (const x of [1, 2, 3, 4, 5, 6]) {
      await storeAged(earlier, x, 60 - x)
    }

    const cache = createTileCache({ dataDirectory, ...sweepLimits })
    await cache.store(tile(7), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)]))
    await cache.swept()

    expect(await keptTiles()).toEqual([6, 7])
  })

  it('removes nothing at the first write of the process when the folder is above its target but under its cap', async () => {
    const earlier = createTileCache({ dataDirectory, maximumBytes: 1_000_000, sweepToBytes: 900_000 })

    for (const x of [1, 2, 3, 4]) {
      await storeAged(earlier, x, 60 - x)
    }

    const cache = createTileCache({ dataDirectory, ...sweepLimits })
    await cache.store(tile(1), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)]))
    await cache.swept()

    expect(await keptTiles()).toEqual([1, 2, 3, 4])

    await cache.store(tile(5), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)]))
    await cache.swept()

    expect(await keptTiles()).toEqual([1, 5])
  })

  it('counts every file of a full folder, past the first few it reads together', async () => {
    const earlier = createTileCache({ dataDirectory, maximumBytes: 1_000_000, sweepToBytes: 900_000 })

    for (const x of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      await storeAged(earlier, x, 60 - x)
    }

    const cache = createTileCache({ dataDirectory, maximumBytes: 12_500, sweepToBytes: 11_000 })
    await cache.store(tile(13), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)]))
    await cache.swept()

    expect(await keptTiles()).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
  })

  it('runs one sweep at a time and ends under the cap when many tiles arrive together', async () => {
    const cache = createTileCache({ dataDirectory, ...sweepLimits })

    await Promise.all(
      Array.from({ length: 12 }, (_, x) =>
        cache.store(tile(x), Buffer.concat([Buffer.from([0x1a, 0xe8, 0x07]), randomBytes(1000)])),
      ),
    )
    await cache.swept()
    await cache.store(tile(100), tileBody)
    await cache.swept()

    const sizes = await Promise.all((await readdir(folder)).map(async (name) => (await stat(join(folder, name))).size))

    expect(sizes.reduce((total, size) => total + size, 0)).toBeLessThanOrEqual(sweepLimits.maximumBytes)
    expect((await readdir(folder)).every((name) => name.endsWith('.mvt.gz'))).toBe(true)
  })

  it('stops when what it cannot remove keeps the folder above its cap, and sweeps again only after more writes (review D)', async () => {
    await mkdir(join(folder, '14-1-5815.mvt.gz'), { recursive: true })
    await mkdir(join(folder, '14-2-5815.mvt.gz'))
    await fetchedDaysAgo(tile(1), 60)
    await fetchedDaysAgo(tile(2), 50)
    const folderBytes = (await stat(join(folder, '14-1-5815.mvt.gz'))).size
    const cache = createTileCache({ dataDirectory, maximumBytes: folderBytes, sweepToBytes: folderBytes / 2 })

    await cache.store(tile(3), tileBody)
    await cache.swept()
    await cache.store(tile(4), tileBody)
    await cache.swept()

    expect(folderBytes).toBeGreaterThan(tileBody.byteLength * 100)
    expect(await keptTiles()).toEqual([1, 2, 4])
  })

  it('leaves other files of the folder alone', async () => {
    const cache = createTileCache({ dataDirectory, ...sweepLimits })
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, 'notes.txt'), randomBytes(9000))

    await storeAged(cache, 1, 3)

    expect((await readdir(folder)).sort()).toEqual(['14-1-5815.mvt.gz', 'notes.txt'])
  })

  it('skips a file that vanished, and checks the date of a file again before it removes it', async () => {
    const cache = createTileCache({ dataDirectory, ...sweepLimits })
    await storeAged(cache, 1, 40)
    const listedAt = (await stat(fileOf(tile(1)))).mtimeMs

    await expect(removeTileFileIfUnchanged(fileOf(tile(9)), listedAt)).resolves.toBe(false)

    await fetchedDaysAgo(tile(1), 0)
    await expect(removeTileFileIfUnchanged(fileOf(tile(1)), listedAt)).resolves.toBe(false)
    expect(await keptTiles()).toEqual([1])

    const fetchedAt = (await stat(fileOf(tile(1)))).mtimeMs
    await expect(removeTileFileIfUnchanged(fileOf(tile(1)), fetchedAt)).resolves.toBe(true)
    expect(await keptTiles()).toEqual([])
  })
})

describe('the age sweep of the tile cache (005 research R6: removed after 90 days without a refresh)', () => {
  const south = { zoom: 14, x: 8471, y: 5816 }

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps a tile for 90 days after its last download', () => {
    expect(mapTileKeptDays).toBe(90)
  })

  it('removes at start the tiles downloaded 90 days ago or more, and keeps a tile of 89 days', async () => {
    const cache = createTileCache({ dataDirectory })
    await cache.store(belAir, tileBody)
    await cache.store(northOfBelAir, tileBody)
    await cache.store(south, tileBody)
    await cache.swept()
    await fetchedDaysAgo(belAir, 90)
    await fetchedDaysAgo(northOfBelAir, 120)
    await fetchedDaysAgo(south, 89)

    cache.start()
    await cache.swept()
    cache.stop()

    expect(await readdir(folder)).toEqual(['14-8471-5816.mvt.gz'])
  })

  it('sweeps again once a day until it is stopped', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const cache = createTileCache({ dataDirectory })
    await cache.store(belAir, tileBody)
    await cache.store(northOfBelAir, tileBody)
    cache.start()
    await cache.swept()

    await fetchedDaysAgo(belAir, 91)
    vi.advanceTimersByTime(day)
    await cache.swept()
    expect(await readdir(folder)).toEqual(['14-8471-5814.mvt.gz'])

    cache.stop()
    await fetchedDaysAgo(northOfBelAir, 91)
    vi.advanceTimersByTime(2 * day)
    await cache.swept()
    expect(await readdir(folder)).toEqual(['14-8471-5814.mvt.gz'])
  })

  it('removes a tile at exactly 90 days and keeps it a millisecond before', async () => {
    const setUp = createTileCache({ dataDirectory })
    await setUp.store(belAir, tileBody)
    await setUp.swept()
    const fetchedAt = (await stat(fileOf(belAir))).mtimeMs

    const justBefore = createTileCache({ dataDirectory, now: () => fetchedAt + mapTileKeptDays * day - 1 })
    justBefore.start()
    await justBefore.swept()
    justBefore.stop()
    expect(await readdir(folder)).toEqual(['14-8471-5815.mvt.gz'])

    const atNinetyDays = createTileCache({ dataDirectory, now: () => fetchedAt + mapTileKeptDays * day })
    atNinetyDays.start()
    await atNinetyDays.swept()
    atNinetyDays.stop()
    expect(await readdir(folder)).toEqual([])
  })

  it('keeps an aged tile downloaded again between the listing and the removal', async () => {
    const setUp = createTileCache({ dataDirectory })
    await setUp.store(belAir, tileBody)
    await setUp.swept()
    await fetchedDaysAgo(belAir, 100)

    const cache = createTileCache({
      dataDirectory,
      now: () => {
        const refreshedAt = new Date()
        utimesSync(fileOf(belAir), refreshedAt, refreshedAt)

        return Date.now()
      },
    })
    cache.start()
    await cache.swept()
    cache.stop()

    expect(await readdir(folder)).toEqual(['14-8471-5815.mvt.gz'])
  })

  it('writes nothing to a tile it keeps: its times stay as they were', async () => {
    const cache = createTileCache({ dataDirectory })
    await cache.store(belAir, tileBody)
    await cache.swept()
    await fetchedDaysAgo(belAir, 10)
    const before = await timesOf(fileOf(belAir))

    cache.start()
    await cache.swept()
    cache.stop()
    await cache.read(belAir)

    expect(await timesOf(fileOf(belAir))).toEqual(before)
  })
})
