import { never } from '@nearby-departures/core'
import { constants } from 'node:fs'
import { access, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MapPlatform, Stop } from '@nearby-departures/core'
import { z } from 'zod'
import { errorMessage } from '../error-message.ts'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'
import { downloadAtlas } from './atlas-download.ts'
import { AtlasParseOutcome, parseAtlasCsv } from './atlas-parse.ts'
import { withUnlistedModes } from './unlisted-modes.ts'
import { nextZurichHour } from './zurich-time.ts'

export type PlatformsByStopId = ReadonlyMap<string, readonly MapPlatform[]>

export interface PlatformsSource {
  load(): Promise<PlatformsByStopId | undefined>
  refresh(signal?: AbortSignal): Promise<PlatformsByStopId | undefined>
}

export interface StopIndex {
  stops: readonly Stop[]
  normalisedNames: readonly string[]
  platformsByStopId: PlatformsByStopId
  atlasStopCount: number
  loadedAt: number
  sourceLastModified?: number
  lastRefreshFailedAt?: number
}

export interface StopIndexStoreOptions {
  dataDirectory: string
  fetch: typeof fetch
  frenchStations: readonly Stop[]
  minimumAtlasStops?: number
  platforms?: PlatformsSource
  onProblem?: (problem: string) => void
}

export interface StopIndexStore {
  start(): Promise<void>
  refresh(): Promise<boolean>
  current(): StopIndex | undefined
  stop(): Promise<void>
}

enum BuildOutcome {
  Built = 'Built',
  Rejected = 'Rejected',
}

interface BuiltIndex {
  outcome: BuildOutcome.Built
  index: StopIndex
}

interface RejectedIndex {
  outcome: BuildOutcome.Rejected
  reason: string
}

type IndexBuild = BuiltIndex | RejectedIndex

interface AtlasCopy {
  csv: string
  downloadedAt: number
  sourceLastModified?: number
}

const refreshHourInZurich = 4
const retryWithoutIndexMilliseconds = 10 * 60_000
const staleCacheMilliseconds = 24 * 60 * 60_000
const maximumStopCountChange = 0.2
const defaultMinimumAtlasStops = 40_000
const cachedCsvName = 'atlas-service-points.csv'
const cachedMetaName = 'atlas-service-points.meta.json'

const cachedMetaSchema = z.object({
  sourceLastModified: z.number().optional(),
  downloadedAt: z.number().optional(),
})

export function nextDailyRefreshAt(now: number): number {
  return nextZurichHour(now, refreshHourInZurich)
}

export function normaliseStopName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
}

export async function isWritableDirectory(path: string): Promise<boolean> {
  try {
    await mkdir(path, { recursive: true })
    await access(path, constants.W_OK)
    return true
  } catch {
    return false
  }
}

export function createStopIndexStore({
  dataDirectory,
  fetch: fetchFunction,
  frenchStations,
  minimumAtlasStops = defaultMinimumAtlasStops,
  platforms: platformsSource,
  onProblem,
}: StopIndexStoreOptions): StopIndexStore {
  let index: StopIndex | undefined
  let platformsByStopId: PlatformsByStopId = new Map()
  let timer: ReturnType<typeof setTimeout> | undefined
  let refreshing: Promise<boolean> | undefined
  let refreshingPlatforms: Promise<void> | undefined
  let download: AbortController | undefined
  let platformsDownload: AbortController | undefined
  let stopped = false

  function withPlatforms(platforms: PlatformsByStopId): void {
    platformsByStopId = platforms

    if (index !== undefined) {
      index = { ...index, platformsByStopId }
    }
  }

  async function downloadPlatforms(source: PlatformsSource): Promise<void> {
    platformsDownload = new AbortController()

    try {
      const platforms = await source.refresh(platformsDownload.signal)

      if (platforms !== undefined && !stopped) {
        withPlatforms(platforms)
      }
    } catch (error) {
      onProblem?.(`platforms refresh failed: ${errorMessage(error)}`)
    } finally {
      platformsDownload = undefined
    }
  }

  function refreshPlatforms(): Promise<void> {
    if (stopped || platformsSource === undefined) {
      return Promise.resolve()
    }

    refreshingPlatforms ??= downloadPlatforms(platformsSource).finally(() => {
      refreshingPlatforms = undefined
    })

    return refreshingPlatforms
  }

  function built(copy: AtlasCopy): IndexBuild {
    const parsed = parseAtlasCsv(copy.csv)
    switch (parsed.outcome) {
      case AtlasParseOutcome.Invalid:
        return { outcome: BuildOutcome.Rejected, reason: parsed.reason }
      case AtlasParseOutcome.Parsed:
        break
      default:
        return never(parsed)
    }

    if (parsed.stops.length < minimumAtlasStops) {
      return {
        outcome: BuildOutcome.Rejected,
        reason: `${String(parsed.stops.length)} stops, below the minimum of ${String(minimumAtlasStops)}`,
      }
    }

    if (index !== undefined) {
      const change = Math.abs(parsed.stops.length - index.atlasStopCount) / index.atlasStopCount
      if (change > maximumStopCountChange) {
        return {
          outcome: BuildOutcome.Rejected,
          reason: `stop count changed from ${String(index.atlasStopCount)} to ${String(parsed.stops.length)}`,
        }
      }
    }

    if (parsed.skippedRows > 0) {
      onProblem?.(`${String(parsed.skippedRows)} invalid atlas rows skipped`)
    }

    const atlasIds = new Set(parsed.stops.map((stop) => stop.id))
    const stops = [
      ...parsed.stops,
      ...frenchStations.filter((station) => !atlasIds.has(station.id)).map(withUnlistedModes),
    ]
    return {
      outcome: BuildOutcome.Built,
      index: {
        stops,
        normalisedNames: stops.map((stop) => normaliseStopName(stop.name)),
        platformsByStopId,
        atlasStopCount: parsed.stops.length,
        loadedAt: copy.downloadedAt,
        ...(copy.sourceLastModified === undefined ? {} : { sourceLastModified: copy.sourceLastModified }),
      },
    }
  }

  async function cachedCopy(): Promise<AtlasCopy | undefined> {
    try {
      const csv = await readFile(join(dataDirectory, cachedCsvName), 'utf8')
      const metaText = await readFile(join(dataDirectory, cachedMetaName), 'utf8').catch(() => '{}')
      const meta = cachedMetaSchema.safeParse(JSON.parse(metaText))
      const sourceLastModified = meta.success ? meta.data.sourceLastModified : undefined
      return {
        csv,
        downloadedAt: (meta.success ? meta.data.downloadedAt : undefined) ?? Date.now(),
        ...(sourceLastModified === undefined ? {} : { sourceLastModified }),
      }
    } catch {
      return undefined
    }
  }

  async function writeCache(copy: AtlasCopy): Promise<void> {
    const meta = {
      downloadedAt: copy.downloadedAt,
      ...(copy.sourceLastModified === undefined ? {} : { sourceLastModified: copy.sourceLastModified }),
    }
    const written = await writeFilesAtomically(dataDirectory, [
      [cachedCsvName, copy.csv],
      [cachedMetaName, `${JSON.stringify(meta)}\n`],
    ])
    if (written.outcome === FilesWriteOutcome.Failed) {
      onProblem?.(`atlas cache not written: ${written.reason}`)
    }
  }

  function failed(reason: string): false {
    if (index !== undefined) {
      index = { ...index, lastRefreshFailedAt: Date.now() }
    }

    onProblem?.(`stop index refresh failed: ${reason}`)
    return false
  }

  async function downloadAndSwap(): Promise<boolean> {
    download = new AbortController()
    try {
      const downloaded = await downloadAtlas(fetchFunction, { signal: download.signal })
      const copy: AtlasCopy = { ...downloaded, downloadedAt: Date.now() }
      const build = built(copy)
      switch (build.outcome) {
        case BuildOutcome.Rejected:
          return failed(build.reason)
        case BuildOutcome.Built:
          index = build.index
          await writeCache(copy)
          return true
        default:
          return never(build)
      }
    } catch (error) {
      return failed(errorMessage(error))
    } finally {
      download = undefined
    }
  }

  function refresh(): Promise<boolean> {
    if (stopped) {
      return Promise.resolve(false)
    }

    refreshing ??= downloadAndSwap().finally(() => {
      refreshing = undefined
    })
    return refreshing
  }

  function schedule(): void {
    if (stopped) {
      return
    }

    const now = Date.now()
    const delay = index === undefined ? retryWithoutIndexMilliseconds : nextDailyRefreshAt(now) - now
    timer = setTimeout(() => {
      void runScheduledRefresh()
    }, delay)
  }

  async function runScheduledRefresh(): Promise<void> {
    if (index === undefined) {
      await refresh()
      schedule()
      return
    }

    void refreshPlatforms()
    schedule()
    await refresh()
  }

  return {
    async start() {
      const cachedPlatforms = await platformsSource?.load().catch((error: unknown) => {
        onProblem?.(`cached platforms copy ignored: ${errorMessage(error)}`)
        return undefined
      })

      if (cachedPlatforms === undefined) {
        void refreshPlatforms()
      } else {
        withPlatforms(cachedPlatforms)
      }

      const copy = await cachedCopy()
      if (copy !== undefined) {
        const build = built(copy)
        if (build.outcome === BuildOutcome.Built) {
          index = build.index
        } else {
          onProblem?.(`cached atlas copy ignored: ${build.reason}`)
        }
      }

      if (index === undefined) {
        await refresh()
        schedule()
      } else if (Date.now() - index.loadedAt >= staleCacheMilliseconds) {
        void runScheduledRefresh()
      } else {
        schedule()
      }
    },
    refresh,
    current: () => index,
    async stop() {
      stopped = true
      clearTimeout(timer)
      download?.abort()
      platformsDownload?.abort()
      await Promise.all([refreshing, refreshingPlatforms])
    },
  }
}
