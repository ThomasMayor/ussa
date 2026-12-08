import { constants } from 'node:fs'
import { open, readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { z } from 'zod'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'

export const tileSetName = 'shortbread_v1'
export const mapTileFreshDays = 30
export const mapTileKeptDays = 90

export interface TileId {
  zoom: number
  x: number
  y: number
}

export interface CachedTile {
  body: Buffer
  fetchedAt: number
}

export interface StoredTile {
  body: Buffer
  kept: boolean
}

export interface TileCache {
  read(tile: TileId): Promise<CachedTile | undefined>
  store(tile: TileId, decodedBody: Uint8Array): Promise<StoredTile>
  swept(): Promise<void>
}

export interface AgedTileCache extends TileCache {
  start(): void
  stop(): void
}

export interface TileCacheOptions {
  dataDirectory: string
  maximumBytes?: number
  sweepToBytes?: number
  onProblem?: (problem: string) => void
  now?: () => number
}

interface ListedFile {
  path: string
  bytes: number
  fetchedAt: number
}

const millisecondsPerDay = 24 * 60 * 60_000
const megabyte = 1024 * 1024
const defaultMaximumBytes = 500 * megabyte
const defaultSweepToBytes = 450 * megabyte
const tileFileSuffix = '.mvt.gz'
const gzipLevel = 6
const gzipMagic = [0x1f, 0x8b]
const statsAtOnce = 8
const ageSweepIntervalMilliseconds = millisecondsPerDay
const gzipOf = promisify(gzip)
const notOwnedFileSchema = z.object({ code: z.literal('EPERM') })

export function isTileStale(fetchedAt: number, now: number): boolean {
  return fetchedAt > now || now - fetchedAt >= mapTileFreshDays * millisecondsPerDay
}

function fileNameOf({ zoom, x, y }: TileId): string {
  return `${String(zoom)}-${String(x)}-${String(y)}${tileFileSuffix}`
}

function isGzip(body: Buffer): boolean {
  return gzipMagic.every((byte, at) => body[at] === byte)
}

export async function removeTileFileIfUnchanged(path: string, fetchedAt: number): Promise<boolean> {
  try {
    if ((await stat(path)).mtimeMs !== fetchedAt) {
      return false
    }

    await unlink(path)

    return true
  } catch {
    return false
  }
}

export function createTileCache({
  dataDirectory,
  maximumBytes = defaultMaximumBytes,
  sweepToBytes = defaultSweepToBytes,
  onProblem,
  now = Date.now,
}: TileCacheOptions): AgedTileCache {
  const folder = join(dataDirectory, 'map-tiles', tileSetName)
  let knownBytes: number | undefined
  let writtenSinceListing = 0
  let sweeping: Promise<void> | undefined
  let ageSweepTimer: ReturnType<typeof setInterval> | undefined
  let notOwnedFileReported = false

  async function listedFile(name: string): Promise<ListedFile | undefined> {
    const path = join(folder, name)

    try {
      const { size, mtimeMs } = await stat(path)

      return { path, bytes: size, fetchedAt: mtimeMs }
    } catch {
      return undefined
    }
  }

  async function listed(): Promise<ListedFile[]> {
    const names = (await readdir(folder)).filter((name) => name.endsWith(tileFileSuffix))
    const files: ListedFile[] = []

    for (let first = 0; first < names.length; first += statsAtOnce) {
      const batch = await Promise.all(names.slice(first, first + statsAtOnce).map(listedFile))
      files.push(...batch.filter((file) => file !== undefined))
    }

    return files
  }

  function reportNotOwnedFile(error: unknown): void {
    if (!notOwnedFileReported && notOwnedFileSchema.safeParse(error).success) {
      notOwnedFileReported = true
      onProblem?.('a cached map tile belongs to another user: it is fetched again')
    }
  }

  function isPastKeeping(file: ListedFile, at: number): boolean {
    return at - file.fetchedAt >= mapTileKeptDays * millisecondsPerDay
  }

  async function withoutAgedFiles(files: readonly ListedFile[]): Promise<ListedFile[]> {
    const at = now()
    const kept: ListedFile[] = []

    for (const file of files) {
      if (!isPastKeeping(file, at) || !(await removeTileFileIfUnchanged(file.path, file.fetchedAt))) {
        kept.push(file)
      }
    }

    return kept
  }

  async function sweep(): Promise<void> {
    writtenSinceListing = 0
    const files = await withoutAgedFiles(await listed())
    let bytes = files.reduce((total, file) => total + file.bytes, 0)

    if (bytes > maximumBytes) {
      for (const file of files.sort((first, second) => first.fetchedAt - second.fetchedAt)) {
        if (bytes <= sweepToBytes) {
          break
        }

        if (await removeTileFileIfUnchanged(file.path, file.fetchedAt)) {
          bytes -= file.bytes
        }
      }
    }

    knownBytes = (bytes > maximumBytes ? sweepToBytes : bytes) + writtenSinceListing
  }

  function sweepNow(): void {
    if (sweeping !== undefined) {
      return
    }

    sweeping = sweep()
      .catch(() => undefined)
      .finally(() => {
        sweeping = undefined
      })
  }

  function sweepWhenDue(): void {
    if (knownBytes !== undefined && knownBytes <= maximumBytes) {
      return
    }

    sweepNow()
  }

  return {
    async read(tile) {
      try {
        const file = await open(join(folder, fileNameOf(tile)), constants.O_RDONLY | constants.O_NOATIME)

        try {
          const { mtimeMs, size } = await file.stat()
          const body = Buffer.allocUnsafe(size)
          const { bytesRead } = await file.read(body, 0, size, 0)

          return bytesRead === size && isGzip(body) ? { body, fetchedAt: mtimeMs } : undefined
        } finally {
          await file.close()
        }
      } catch (error) {
        reportNotOwnedFile(error)

        return undefined
      }
    },
    async store(tile, decodedBody) {
      const body = await gzipOf(decodedBody, { level: gzipLevel })
      const written = await writeFilesAtomically(folder, [[fileNameOf(tile), body]])
      const kept = written.outcome === FilesWriteOutcome.Written

      if (kept) {
        writtenSinceListing += body.byteLength
        knownBytes = knownBytes === undefined ? undefined : knownBytes + body.byteLength
        sweepWhenDue()
      }

      return { body, kept }
    },
    async swept() {
      while (sweeping !== undefined) {
        await sweeping
      }
    },
    start() {
      if (ageSweepTimer !== undefined) {
        return
      }

      sweepNow()
      ageSweepTimer = setInterval(sweepNow, ageSweepIntervalMilliseconds)
      ageSweepTimer.unref()
    },
    stop() {
      clearInterval(ageSweepTimer)
      ageSweepTimer = undefined
    },
  }
}
