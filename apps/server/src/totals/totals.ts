import { z } from 'zod'
import { dayKeyOf } from '../swiss-day.ts'

export enum TotalKind {
  NearbyBoardsAnswered = 'NearbyBoardsAnswered',
  StopBoardsAnswered = 'StopBoardsAnswered',
  SearchesAnswered = 'SearchesAnswered',
  MapStopsAnswered = 'MapStopsAnswered',
  MapPiecesAnswered = 'MapPiecesAnswered',
  ProviderRequestsSent = 'ProviderRequestsSent',
  ProviderRefusals = 'ProviderRefusals',
  StopsFromKeptCopy = 'StopsFromKeptCopy',
  MapPiecesFromDisk = 'MapPiecesFromDisk',
  MapPiecesFirstFetched = 'MapPiecesFirstFetched',
  MapPiecesRefreshed = 'MapPiecesRefreshed',
  MapPiecesUnavailable = 'MapPiecesUnavailable',
}

export interface TotalsCounter {
  count(kind: TotalKind): void
}

export const notCounting: TotalsCounter = {
  count: () => undefined,
}

export type DayTotals = ReadonlyMap<TotalKind, number>
export type TotalsRecord = ReadonlyMap<string, DayTotals>

export const keptDays = 365

const dayMilliseconds = 24 * 60 * 60_000

export const totalsFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  days: z.record(z.iso.date(), z.partialRecord(z.enum(TotalKind), z.int().check(z.gte(1)))),
})

export type TotalsFile = z.infer<typeof totalsFileSchema>

function calendarDayBefore(dayKey: string, days: number): string {
  return new Date(Date.parse(`${dayKey}T00:00:00Z`) - days * dayMilliseconds).toISOString().slice(0, 10)
}

export function counted(record: TotalsRecord, kind: TotalKind, time: number): TotalsRecord {
  const dayKey = dayKeyOf(time)
  const dayTotals = new Map(record.get(dayKey))
  dayTotals.set(kind, (dayTotals.get(kind) ?? 0) + 1)

  return new Map(record).set(dayKey, dayTotals)
}

export function recentDays(record: TotalsRecord, now: number): TotalsRecord {
  const today = dayKeyOf(now)
  const firstKeptDay = calendarDayBefore(today, keptDays - 1)

  return new Map([...record].filter(([dayKey]) => dayKey >= firstKeptDay && dayKey <= today))
}

export function writtenForm(record: TotalsRecord, now: number): TotalsFile {
  return {
    schemaVersion: 1,
    days: Object.fromEntries(
      [...recentDays(record, now)]
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([dayKey, dayTotals]) => [dayKey, Object.fromEntries(dayTotals)]),
    ),
  }
}

function recordOf(file: TotalsFile): TotalsRecord {
  return new Map(
    Object.entries(file.days).map(([dayKey, kinds]) => [
      dayKey,
      new Map(
        Object.values(TotalKind).flatMap((kind): [TotalKind, number][] => {
          const value = kinds[kind]

          return value === undefined ? [] : [[kind, value]]
        }),
      ),
    ]),
  )
}

export function parsedTotals(text: string): TotalsRecord | undefined {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return undefined
  }

  const file = totalsFileSchema.safeParse(json)

  return file.success ? recordOf(file.data) : undefined
}
