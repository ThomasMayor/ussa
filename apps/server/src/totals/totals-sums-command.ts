import { never } from '@nearby-departures/core'
import { recentDays } from './totals.ts'
import { readTotals, TotalsReadOutcome } from './totals-store.ts'
import {
  PeriodOutcome,
  periodOf,
  printedPeriodRefusal,
  printedSums,
  type TotalsPeriod,
  TotalsSumsOutcome,
  totalsSumsOf,
} from './totals-sums.ts'

export const totalsSumsArgument = 'totals-sums'

export interface TotalsSumsReport {
  text: string
  exitCode: 0 | 1
}

async function periodSumsReport(dataDirectory: string, period: TotalsPeriod, now: number): Promise<TotalsSumsReport> {
  const read = await readTotals(dataDirectory)
  switch (read.outcome) {
    case TotalsReadOutcome.Read:
    case TotalsReadOutcome.Missing: {
      const record = read.outcome === TotalsReadOutcome.Read ? recentDays(read.record, now) : new Map()
      const sums = totalsSumsOf(record, period)

      return { text: printedSums(sums), exitCode: sums.outcome === TotalsSumsOutcome.Sums ? 0 : 1 }
    }
    case TotalsReadOutcome.Unusable:
      return { text: 'The totals file could not be read: no sums.', exitCode: 1 }
    default:
      return never(read)
  }
}

export async function totalsSumsReport(
  dataDirectory: string,
  argumentsGiven: readonly string[],
  now = Date.now(),
): Promise<TotalsSumsReport> {
  const reading = periodOf(argumentsGiven, now)
  switch (reading.outcome) {
    case PeriodOutcome.Period:
      return periodSumsReport(dataDirectory, reading.period, now)
    case PeriodOutcome.Missing:
    case PeriodOutcome.TooShort:
      return { text: printedPeriodRefusal(reading.outcome), exitCode: 1 }
    default:
      return never(reading)
  }
}
