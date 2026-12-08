import { type Departure, never } from '@nearby-departures/core'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tpgOperatorId } from '@nearby-departures/ojp'
import { z } from 'zod'
import { errorMessage } from '../error-message.ts'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'
import { downloadTpgLines } from './tpg-lines-download.ts'
import { parseTpgLines, TpgLinesOutcome } from './tpg-lines-parse.ts'

export const lineColoursRefreshMilliseconds = 7 * 24 * 60 * 60_000
export const lineColoursRetryMilliseconds = 6 * 60 * 60_000

const cachedPageName = 'tpg-lines.html'
const cachedMetaName = 'tpg-lines.meta.json'

const cachedMetaSchema = z.object({ fetchedAt: z.number() })

export interface LineColoursOptions {
  dataDirectory: string
  fetch: typeof fetch
  deliveredCopy?: ReadonlyMap<string, string>
  onProblem?: (problem: string) => void
}

export interface LineColourSource {
  colourOf(operatorId: string | undefined, lineCode: string): string | undefined
}

export function withLineColour(departure: Departure, lineColours: LineColourSource | undefined): Departure {
  const lineColour = lineColours?.colourOf(departure.operatorId, departure.lineCode)

  return lineColour === undefined ? departure : { ...departure, lineColour }
}

export interface LineColours extends LineColourSource {
  start(): Promise<void>
  refresh(): Promise<boolean>
  stop(): Promise<void>
}

interface LineTable {
  colours: ReadonlyMap<string, string>
  fetchedAt: number
}

function isRecent(fetchedAt: number, now: number): boolean {
  const age = now - fetchedAt
  return age >= 0 && age < lineColoursRefreshMilliseconds
}

function skippedProblem(skippedLines: readonly string[]): string {
  const count = skippedLines.length
  return `${String(count)} TPG ${count === 1 ? 'line' : 'lines'} skipped, the first: ${skippedLines[0] ?? ''}`
}

export function createLineColours({
  dataDirectory,
  fetch: fetchFunction,
  deliveredCopy,
  onProblem,
}: LineColoursOptions): LineColours {
  let table: LineTable | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let refreshing: Promise<boolean> | undefined
  let download: AbortController | undefined
  let stopped = false

  async function cachedFetchedAt(): Promise<number> {
    try {
      const meta = cachedMetaSchema.safeParse(JSON.parse(await readFile(join(dataDirectory, cachedMetaName), 'utf8')))
      return meta.success ? meta.data.fetchedAt : 0
    } catch {
      return 0
    }
  }

  async function cachedTable(): Promise<LineTable | undefined> {
    const page = await readFile(join(dataDirectory, cachedPageName), 'utf8').catch(() => undefined)
    if (page === undefined) {
      return undefined
    }

    const parsed = parseTpgLines(page)
    switch (parsed.outcome) {
      case TpgLinesOutcome.Parsed:
        return { colours: parsed.colours, fetchedAt: await cachedFetchedAt() }
      case TpgLinesOutcome.Invalid:
        onProblem?.(`cached TPG lines ignored: ${parsed.reason}`)
        return undefined
      default:
        return never(parsed)
    }
  }

  async function writeCache(page: string, fetchedAt: number): Promise<void> {
    const written = await writeFilesAtomically(dataDirectory, [
      [cachedPageName, page],
      [cachedMetaName, `${JSON.stringify({ fetchedAt })}\n`],
    ])
    if (written.outcome === FilesWriteOutcome.Failed) {
      onProblem?.(`TPG lines cache not written: ${written.reason}`)
    }
  }

  function failed(reason: string): false {
    onProblem?.(`line colours refresh failed: ${reason}`)
    return false
  }

  async function downloadAndSwap(): Promise<boolean> {
    download = new AbortController()
    try {
      const page = await downloadTpgLines(fetchFunction, { signal: download.signal })
      const parsed = parseTpgLines(page)
      switch (parsed.outcome) {
        case TpgLinesOutcome.Invalid:
          return failed(parsed.reason)
        case TpgLinesOutcome.Parsed: {
          if (parsed.skippedLines.length > 0) {
            onProblem?.(skippedProblem(parsed.skippedLines))
          }

          const fetchedAt = Date.now()
          await writeCache(page, fetchedAt)
          table = { colours: parsed.colours, fetchedAt }
          return true
        }
        default:
          return never(parsed)
      }
    } catch (error) {
      return stopped ? false : failed(errorMessage(error))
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

  function scheduleIn(delay: number): void {
    if (stopped) {
      return
    }

    clearTimeout(timer)
    timer = setTimeout(() => {
      void refresh().then((refreshed) => {
        scheduleNext(refreshed)
      })
    }, delay)
  }

  function scheduleNext(lastRefreshSucceeded: boolean): void {
    if (table !== undefined && lastRefreshSucceeded) {
      scheduleIn(table.fetchedAt + lineColoursRefreshMilliseconds - Date.now())
    } else {
      scheduleIn(lineColoursRetryMilliseconds)
    }
  }

  return {
    async start() {
      table = await cachedTable()
      if (table !== undefined && isRecent(table.fetchedAt, Date.now())) {
        scheduleNext(true)
        return
      }

      scheduleNext(await refresh())
    },
    refresh,
    colourOf(operatorId, lineCode) {
      if (operatorId !== tpgOperatorId) {
        return undefined
      }

      return (table?.colours ?? deliveredCopy)?.get(lineCode)
    },
    async stop() {
      stopped = true
      clearTimeout(timer)
      download?.abort()
      await refreshing
    },
  }
}
