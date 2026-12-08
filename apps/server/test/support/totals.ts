import { TotalKind, type TotalsCounter, type TotalsRecord } from '../../src/totals/totals.ts'

export interface RecordingTotals extends TotalsCounter {
  readonly counted: TotalKind[]
  countOf(kind: TotalKind): number
}

export function recordingTotals(): RecordingTotals {
  const counted: TotalKind[] = []

  return {
    counted,
    count(kind) {
      counted.push(kind)
    },
    countOf(kind) {
      return counted.filter((countedKind) => countedKind === kind).length
    },
  }
}

export function recordOf(entries: Record<string, Partial<Record<TotalKind, number>>>): TotalsRecord {
  return new Map(
    Object.entries(entries).map(([dayKey, kinds]) => [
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
