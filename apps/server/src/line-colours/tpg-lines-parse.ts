import { never } from '@nearby-departures/core'
import { z } from 'zod'

export enum TpgLinesOutcome {
  Parsed = 'Parsed',
  Invalid = 'Invalid',
}

export interface ParsedTpgLines {
  outcome: TpgLinesOutcome.Parsed
  colours: ReadonlyMap<string, string>
  skippedLines: readonly string[]
}

export interface InvalidTpgLines {
  outcome: TpgLinesOutcome.Invalid
  reason: string
}

export type TpgLinesResult = ParsedTpgLines | InvalidTpgLines

export interface TpgLinesParseOptions {
  minimumLines?: number
}

const defaultMinimumLines = 50
const longestQuote = 40
const tableStarts = /\blignes\s*=\s*\{/g
const pageColour = /^#[0-9A-Fa-f]{6}$/

const tableSchema = z.record(z.string(), z.unknown())
const lineSchema = z.object({ couleur: z.object({ color: z.string() }) })

function invalid(reason: string): InvalidTpgLines {
  return { outcome: TpgLinesOutcome.Invalid, reason }
}

function quoted(pageText: string): string {
  return JSON.stringify(pageText.length > longestQuote ? `${pageText.slice(0, longestQuote)}…` : pageText)
}

function closingBraceIndex(text: string, openingBraceIndex: number): number | undefined {
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = openingBraceIndex; index < text.length; index += 1) {
    const character = text.charAt(index)
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === '"') {
        inString = false
      }
    } else if (character === '"') {
      inString = true
    } else if (character === '{') {
      depth += 1
    } else if (character === '}') {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }

  return undefined
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function linesOf(table: Record<string, unknown>, minimumLines: number): TpgLinesResult {
  const colours = new Map<string, string>()
  const skippedLines: string[] = []
  for (const [code, value] of Object.entries(table)) {
    const line = lineSchema.safeParse(value)
    if (code === '') {
      skippedLines.push('a line has no code')
    } else if (!line.success) {
      skippedLines.push(`line ${quoted(code)} has no colour`)
    } else if (!pageColour.test(line.data.couleur.color)) {
      skippedLines.push(`line ${quoted(code)} has the colour ${quoted(line.data.couleur.color)}`)
    } else {
      colours.set(code, line.data.couleur.color.toUpperCase())
    }
  }

  if (colours.size < minimumLines) {
    return invalid(`${String(colours.size)} lines, below the minimum of ${String(minimumLines)}`)
  }

  return { outcome: TpgLinesOutcome.Parsed, colours, skippedLines }
}

function tableAt(page: string, openingBraceIndex: number, minimumLines: number): TpgLinesResult {
  const closingIndex = closingBraceIndex(page, openingBraceIndex)
  if (closingIndex === undefined) {
    return invalid('the line table is not closed')
  }

  const table = tableSchema.safeParse(parsedJson(page.slice(openingBraceIndex, closingIndex + 1)))
  if (!table.success) {
    return invalid('the line table is not JSON')
  }

  return linesOf(table.data, minimumLines)
}

export function parseTpgLines(
  page: string,
  { minimumLines = defaultMinimumLines }: TpgLinesParseOptions = {},
): TpgLinesResult {
  let firstRejection: InvalidTpgLines | undefined
  for (const start of page.matchAll(tableStarts)) {
    const result = tableAt(page, start.index + start[0].length - 1, minimumLines)
    switch (result.outcome) {
      case TpgLinesOutcome.Parsed:
        return result
      case TpgLinesOutcome.Invalid:
        firstRejection ??= result
        break
      default:
        return never(result)
    }
  }

  return firstRejection ?? invalid('no line table in the page')
}
