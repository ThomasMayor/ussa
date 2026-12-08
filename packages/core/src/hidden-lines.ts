import * as z from 'zod/mini'
import { type Departure, knownTransportModeSchema, nonEmptyStringSchema } from './api-schema.ts'
import type { WayOut } from './board.ts'
import { isInDepartureWindow } from './departure.ts'
import { compareLineCodes } from './line-code.ts'
import { knownTransportModes } from './transport-mode.ts'

export const hiddenLineSchema = z.object({
  lineIds: z.array(nonEmptyStringSchema).check(
    z.minLength(1),
    z.refine((lineIds) => new Set(lineIds).size === lineIds.length, 'A line id is listed twice'),
  ),
  lineCode: nonEmptyStringSchema,
  mode: knownTransportModeSchema,
})

export type HiddenLine = z.infer<typeof hiddenLineSchema>

interface BoardWithStops {
  stops: readonly { id: string }[]
  departures: readonly Departure[]
}

function sharesALineId(first: HiddenLine, second: HiddenLine): boolean {
  return first.lineIds.some((lineId) => second.lineIds.includes(lineId))
}

export function hiddenLineIdsOf(lines: readonly HiddenLine[]): string[] {
  return lines.flatMap((line) => line.lineIds)
}

export function readHiddenLines(stored: unknown): HiddenLine[] {
  if (!Array.isArray(stored)) {
    return []
  }

  const lines: HiddenLine[] = []

  for (const item of stored) {
    const parsed = hiddenLineSchema.safeParse(item)

    if (parsed.success && !lines.some((line) => sharesALineId(line, parsed.data))) {
      lines.push(parsed.data)
    }
  }

  return lines
}

export function hiddenLineOf(wayOut: Pick<WayOut, 'lineIds' | 'lineCode' | 'mode'>): HiddenLine {
  return { lineIds: [...wayOut.lineIds], lineCode: wayOut.lineCode, mode: wayOut.mode }
}

export function withHiddenLine(lines: HiddenLine[], line: HiddenLine): HiddenLine[] {
  const touched = lines.filter((existing) => sharesALineId(existing, line))
  const lineIds = [...new Set([...hiddenLineIdsOf(touched), ...line.lineIds])].sort()
  const first = touched[0]

  if (first?.lineIds.length === lineIds.length) {
    return lines
  }

  const merged = { lineIds, lineCode: line.lineCode, mode: line.mode }

  if (first === undefined) {
    return [...lines, merged]
  }

  return lines.flatMap((existing) => {
    if (existing === first) {
      return [merged]
    }

    return touched.includes(existing) ? [] : [existing]
  })
}

export function withoutHiddenLine(lines: HiddenLine[], line: HiddenLine): HiddenLine[] {
  const kept = lines.filter((existing) => !sharesALineId(existing, line))

  return kept.length === lines.length ? lines : kept
}

export function sortHiddenLines(lines: readonly HiddenLine[]): HiddenLine[] {
  return [...lines].sort(
    (first, second) =>
      knownTransportModes.indexOf(first.mode) - knownTransportModes.indexOf(second.mode) ||
      compareLineCodes(first.lineCode, second.lineCode),
  )
}

export function withoutHiddenLines<Board extends { departures: readonly Departure[] }>(
  board: Board,
  lineIds: readonly string[],
): Board {
  const departures = board.departures.filter((departure) => !lineIds.includes(departure.lineId))

  return departures.length === board.departures.length ? board : { ...board, departures }
}

export function hiddenLinesOn(
  departures: readonly Departure[],
  lines: readonly HiddenLine[],
  now: number,
): HiddenLine[] {
  const inHourLineIds = new Set(
    departures.filter((departure) => isInDepartureWindow(departure, now)).map((departure) => departure.lineId),
  )

  return lines.filter((line) => line.lineIds.some((lineId) => inHourLineIds.has(lineId)))
}

export function stopsShowingOnlyHiddenLines(
  board: BoardWithStops,
  lines: readonly HiddenLine[],
  now: number,
): string[] {
  const hiddenLineIds = new Set(hiddenLineIdsOf(lines))

  return board.stops
    .map((stop) => stop.id)
    .filter((stopId) => {
      const inHour = board.departures.filter(
        (departure) => departure.stopId === stopId && isInDepartureWindow(departure, now),
      )

      return inHour.length > 0 && inHour.every((departure) => hiddenLineIds.has(departure.lineId))
    })
}
