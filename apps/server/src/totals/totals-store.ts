import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import { z } from 'zod'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'
import {
  counted,
  parsedTotals,
  recentDays,
  type TotalKind,
  type TotalsCounter,
  type TotalsRecord,
  writtenForm,
} from './totals.ts'

export const totalsFileName = 'totals.json'
export const totalsWriteIntervalMilliseconds = 60 * 60_000

export enum TotalsReadOutcome {
  Read = 'Read',
  Missing = 'Missing',
  Unusable = 'Unusable',
}

export type TotalsRead =
  | { outcome: TotalsReadOutcome.Read; record: TotalsRecord }
  | { outcome: TotalsReadOutcome.Missing }
  | { outcome: TotalsReadOutcome.Unusable }

export interface TotalsStoreOptions {
  dataDirectory: string
  now?: () => number
  writeFiles?: typeof writeFilesAtomically
  onProblem?: (problem: string) => void
}

export interface TotalsStore extends TotalsCounter {
  load(): Promise<void>
  start(): void
  stop(): Promise<void>
  record(): TotalsRecord
}

const missingFileErrorSchema = z.object({ code: z.literal('ENOENT') })

function isMissingFile(error: unknown): boolean {
  return missingFileErrorSchema.safeParse(error).success
}

export async function readTotals(dataDirectory: string): Promise<TotalsRead> {
  let text: string
  try {
    text = await readFile(join(dataDirectory, totalsFileName), 'utf8')
  } catch (error) {
    return isMissingFile(error) ? { outcome: TotalsReadOutcome.Missing } : { outcome: TotalsReadOutcome.Unusable }
  }

  const record = parsedTotals(text)

  return record === undefined ? { outcome: TotalsReadOutcome.Unusable } : { outcome: TotalsReadOutcome.Read, record }
}

export function createTotalsStore({
  dataDirectory,
  now = Date.now,
  writeFiles = writeFilesAtomically,
  onProblem,
}: TotalsStoreOptions): TotalsStore {
  let record: TotalsRecord = new Map()
  let revision = 0
  let writtenRevision = 0
  let writing: Promise<void> | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  async function write(): Promise<void> {
    const revisionAtStart = revision
    const written = await writeFiles(dataDirectory, [
      [totalsFileName, `${JSON.stringify(writtenForm(record, now()))}\n`],
    ])

    if (written.outcome === FilesWriteOutcome.Failed) {
      onProblem?.('the totals could not be written; their counts stay in memory')
      return
    }

    writtenRevision = revisionAtStart
  }

  function dropDaysNoLongerKept(): void {
    const kept = recentDays(record, now())
    if (kept.size !== record.size) {
      record = kept
      revision += 1
    }
  }

  function writeIfChanged(): Promise<void> {
    if (writing !== undefined || revision === writtenRevision) {
      return writing ?? Promise.resolve()
    }

    writing = write().finally(() => {
      writing = undefined
    })

    return writing
  }

  return {
    async load() {
      const read = await readTotals(dataDirectory)
      switch (read.outcome) {
        case TotalsReadOutcome.Read:
          record = read.record
          break
        case TotalsReadOutcome.Missing:
          break
        case TotalsReadOutcome.Unusable:
          onProblem?.('the totals file could not be read; the counts start from an empty record')
          break
        default:
          never(read)
      }

      dropDaysNoLongerKept()
    },
    start() {
      timer = setInterval(() => {
        dropDaysNoLongerKept()
        void writeIfChanged()
      }, totalsWriteIntervalMilliseconds)
    },
    async stop() {
      clearInterval(timer)
      timer = undefined
      await writing
      await writeIfChanged()
    },
    count(kind: TotalKind) {
      record = counted(record, kind, now())
      revision += 1
    },
    record: () => record,
  }
}
