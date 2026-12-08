import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import { z } from 'zod'
import { type DeliveredColourCopy, deliveredColourCopySchema } from '../src/line-colours/delivered-colour-copy.ts'
import { downloadTpgLines } from '../src/line-colours/tpg-lines-download.ts'
import { parseTpgLines, TpgLinesOutcome } from '../src/line-colours/tpg-lines-parse.ts'
import { dayKeyOf } from '../src/swiss-day.ts'

export const deliveredColourCopyPath = join(import.meta.dirname, '..', 'data', 'tpg-line-colours.json')

export enum TpgColourCopyOutcome {
  Built = 'Built',
  Refused = 'Refused',
}

export type TpgColourCopyResult =
  | { outcome: TpgColourCopyOutcome.Built; copy: DeliveredColourCopy }
  | { outcome: TpgColourCopyOutcome.Refused; reason: string }

export interface TpgColourCopySaving {
  outcome: TpgColourCopyOutcome
  message: string
}

function refused(reason: string): TpgColourCopyResult {
  return { outcome: TpgColourCopyOutcome.Refused, reason }
}

export function tpgColourCopyOf(page: string, fetchedOn: string): TpgColourCopyResult {
  const parsed = parseTpgLines(page)
  switch (parsed.outcome) {
    case TpgLinesOutcome.Invalid:
      return refused(parsed.reason)
    case TpgLinesOutcome.Parsed: {
      const copy = deliveredColourCopySchema.safeParse({ fetchedOn, colours: Object.fromEntries(parsed.colours) })

      return copy.success
        ? { outcome: TpgColourCopyOutcome.Built, copy: copy.data }
        : refused(z.prettifyError(copy.error))
    }
    default:
      return never(parsed)
  }
}

export async function downloadedTpgColourCopy(fetchFunction: typeof fetch, now: number): Promise<TpgColourCopyResult> {
  let page: string
  try {
    page = await downloadTpgLines(fetchFunction)
  } catch (error) {
    return refused(error instanceof Error ? error.message : String(error))
  }

  return tpgColourCopyOf(page, dayKeyOf(now))
}

export async function savedTpgColourCopy(
  result: TpgColourCopyResult,
  outputPath: string,
): Promise<TpgColourCopySaving> {
  switch (result.outcome) {
    case TpgColourCopyOutcome.Refused:
      return { outcome: result.outcome, message: `No copy written: ${result.reason}` }
    case TpgColourCopyOutcome.Built: {
      await writeFile(outputPath, `${JSON.stringify(result.copy, null, 2)}\n`)
      const lineCount = Object.keys(result.copy.colours).length

      return {
        outcome: result.outcome,
        message: `${String(lineCount)} TPG lines of ${result.copy.fetchedOn} written to ${outputPath}`,
      }
    }
    default:
      return never(result)
  }
}
