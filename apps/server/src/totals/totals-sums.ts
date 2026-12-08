import { never } from '@nearby-departures/core'
import { z } from 'zod'
import { dayKeyOf } from '../swiss-day.ts'
import { TotalKind, type TotalsRecord } from './totals.ts'
import { totalsWriteIntervalMilliseconds } from './totals-store.ts'

export const minimumSumDays = 7

const dayMilliseconds = 24 * 60 * 60_000
const lastDayWrittenAfterMilliseconds = totalsWriteIntervalMilliseconds + 5 * 60_000

export interface TotalsPeriod {
  firstDay: string
  lastDay: string
}

export enum PeriodOutcome {
  Period = 'Period',
  Missing = 'Missing',
  TooShort = 'TooShort',
}

export type PeriodRefusal = PeriodOutcome.Missing | PeriodOutcome.TooShort

export type PeriodReading = { outcome: PeriodOutcome.Period; period: TotalsPeriod } | { outcome: PeriodRefusal }

export enum TotalsSumsOutcome {
  Sums = 'Sums',
  TooFewDays = 'TooFewDays',
}

export type TotalsSums =
  | {
      outcome: TotalsSumsOutcome.Sums
      period: TotalsPeriod
      days: number
      sums: ReadonlyMap<TotalKind, number>
      highestDailyProviderRequests: number
    }
  | { outcome: TotalsSumsOutcome.TooFewDays }

const calendarDaySchema = z.iso.date()

function daysSpanned({ firstDay, lastDay }: TotalsPeriod): number {
  return (Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${firstDay}T00:00:00Z`)) / dayMilliseconds + 1
}

export function periodOf(argumentsGiven: readonly string[], now: number): PeriodReading {
  const [firstDay, lastDay] = argumentsGiven
  if (
    argumentsGiven.length !== 2 ||
    firstDay === undefined ||
    lastDay === undefined ||
    !calendarDaySchema.safeParse(firstDay).success ||
    !calendarDaySchema.safeParse(lastDay).success
  ) {
    return { outcome: PeriodOutcome.Missing }
  }

  const period = { firstDay, lastDay }
  if (daysSpanned(period) < minimumSumDays || lastDay >= dayKeyOf(now - lastDayWrittenAfterMilliseconds)) {
    return { outcome: PeriodOutcome.TooShort }
  }

  return { outcome: PeriodOutcome.Period, period }
}

export function totalsSumsOf(record: TotalsRecord, period: TotalsPeriod): TotalsSums {
  const dayTotals = [...record]
    .filter(([dayKey]) => dayKey >= period.firstDay && dayKey <= period.lastDay)
    .map(([, totals]) => totals)
  if (dayTotals.length < minimumSumDays) {
    return { outcome: TotalsSumsOutcome.TooFewDays }
  }

  const sums = new Map(
    Object.values(TotalKind).flatMap((kind): [TotalKind, number][] => {
      const present = dayTotals.flatMap((totals) => {
        const value = totals.get(kind)

        return value === undefined ? [] : [value]
      })

      return present.length === 0 ? [] : [[kind, present.reduce((sum, value) => sum + value, 0)]]
    }),
  )

  return {
    outcome: TotalsSumsOutcome.Sums,
    period,
    days: dayTotals.length,
    sums,
    highestDailyProviderRequests: Math.max(
      0,
      ...dayTotals.map((totals) => totals.get(TotalKind.ProviderRequestsSent) ?? 0),
    ),
  }
}

export function printedPeriodRefusal(refusal: PeriodRefusal): string {
  switch (refusal) {
    case PeriodOutcome.Missing:
      return 'Give the period: totals-sums <first-day> <last-day>.'
    case PeriodOutcome.TooShort:
      return `The period must span at least ${String(minimumSumDays)} whole days, ended over an hour ago: no sums.`
    default:
      return never(refusal)
  }
}

export function printedSums(totalsSums: TotalsSums): string {
  switch (totalsSums.outcome) {
    case TotalsSumsOutcome.TooFewDays:
      return `The totals hold fewer than ${String(minimumSumDays)} days in this period: no sums.`
    case TotalsSumsOutcome.Sums:
      return [
        `period ${totalsSums.period.firstDay} ${totalsSums.period.lastDay}`,
        `days ${String(totalsSums.days)}`,
        ...[...totalsSums.sums].map(([kind, sum]) => `${kind} ${String(sum)}`),
        `highest daily ${TotalKind.ProviderRequestsSent} ${String(totalsSums.highestDailyProviderRequests)}`,
      ].join('\n')
    default:
      return never(totalsSums)
  }
}
