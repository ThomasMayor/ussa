import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { errorMessage } from '../error-message.ts'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'
import { boundedDownload } from '../remote-files/bounded-download.ts'
import type { PlatformsByStopId, PlatformsSource } from './stop-index.ts'
import { parseTrafficPointsCsv, platformsByStopIdOf, TrafficPointsParseOutcome } from './traffic-points-parse.ts'

export const trafficPointsPermalink =
  'https://data.opentransportdata.swiss/dataset/traffic-point-v2/resource_permalink/actual-date-world-traffic-point.csv'

const defaultTimeoutMilliseconds = 120_000
const defaultMaximumBytes = 100 * 1024 * 1024
const defaultMinimumPlatforms = 5000
const cachedCsvName = 'atlas-traffic-points.csv'

export interface TrafficPointsDownloadOptions {
  signal?: AbortSignal | undefined
  timeoutMilliseconds?: number
  maximumBytes?: number
}

export interface TrafficPointsSourceOptions {
  dataDirectory: string
  fetch: typeof fetch
  minimumPlatforms?: number
  onProblem?: (problem: string) => void
}

enum ReadOutcome {
  Read = 'Read',
  Refused = 'Refused',
}

type PlatformsRead =
  { outcome: ReadOutcome.Read; platforms: PlatformsByStopId } | { outcome: ReadOutcome.Refused; reason: string }

export async function downloadTrafficPoints(
  fetchFunction: typeof fetch,
  {
    signal,
    timeoutMilliseconds = defaultTimeoutMilliseconds,
    maximumBytes = defaultMaximumBytes,
  }: TrafficPointsDownloadOptions = {},
): Promise<string> {
  const { text } = await boundedDownload(fetchFunction, trafficPointsPermalink, 'Traffic point file', {
    signal,
    timeoutMilliseconds,
    maximumBytes,
  })

  return text
}

export function createTrafficPointsSource({
  dataDirectory,
  fetch: fetchFunction,
  minimumPlatforms = defaultMinimumPlatforms,
  onProblem,
}: TrafficPointsSourceOptions): PlatformsSource {
  function platformsOf(csv: string): PlatformsRead {
    const parsed = parseTrafficPointsCsv(csv)

    if (parsed.outcome === TrafficPointsParseOutcome.Invalid) {
      return { outcome: ReadOutcome.Refused, reason: parsed.reason }
    }

    if (parsed.platforms.length < minimumPlatforms) {
      return {
        outcome: ReadOutcome.Refused,
        reason: `${String(parsed.platforms.length)} platforms, below the minimum of ${String(minimumPlatforms)}`,
      }
    }

    if (parsed.skippedRows > 0) {
      onProblem?.(`${String(parsed.skippedRows)} invalid traffic point rows skipped`)
    }

    return { outcome: ReadOutcome.Read, platforms: platformsByStopIdOf(parsed.platforms) }
  }

  return {
    async load() {
      const csv = await readFile(join(dataDirectory, cachedCsvName), 'utf8').catch(() => undefined)

      if (csv === undefined) {
        return undefined
      }

      const read = platformsOf(csv)

      if (read.outcome === ReadOutcome.Refused) {
        onProblem?.(`cached platforms copy ignored: ${read.reason}`)
        return undefined
      }

      return read.platforms
    },
    async refresh(signal) {
      try {
        const csv = await downloadTrafficPoints(fetchFunction, { signal })
        const read = platformsOf(csv)

        if (read.outcome === ReadOutcome.Refused) {
          onProblem?.(`platforms refresh failed: ${read.reason}`)
          return undefined
        }

        const written = await writeFilesAtomically(dataDirectory, [[cachedCsvName, csv]])

        if (written.outcome === FilesWriteOutcome.Failed) {
          onProblem?.(`platforms copy not written: ${written.reason}`)
        }

        return read.platforms
      } catch (error) {
        if (signal?.aborted !== true) {
          onProblem?.(`platforms refresh failed: ${errorMessage(error)}`)
        }

        return undefined
      }
    },
  }
}
