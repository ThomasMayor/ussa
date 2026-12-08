import { describe, expect, it } from 'vitest'
import { TotalKind, type TotalsRecord } from '../src/totals/totals.ts'
import { recordOf } from './support/totals.ts'
import {
  minimumSumDays,
  PeriodOutcome,
  periodOf,
  type PeriodRefusal,
  printedPeriodRefusal,
  printedSums,
  type TotalsPeriod,
  TotalsSumsOutcome,
  totalsSumsOf,
} from '../src/totals/totals-sums.ts'

function daysFrom(firstDayOfMonth: number, days: number, kinds: (index: number) => Partial<Record<TotalKind, number>>) {
  return Object.fromEntries(
    Array.from({ length: days }, (_, index) => [
      `2026-12-${String(firstDayOfMonth + index).padStart(2, '0')}`,
      kinds(index),
    ]),
  )
}

function weekOf(days: number, kinds: (index: number) => Partial<Record<TotalKind, number>>): TotalsRecord {
  return recordOf(daysFrom(1, days, kinds))
}

const firstEightDays: TotalsPeriod = { firstDay: '2026-12-01', lastDay: '2026-12-08' }
const eightDays = weekOf(8, (index) => ({
  NearbyBoardsAnswered: 10 + index,
  ProviderRequestsSent: [30, 140, 25, 60, 61, 7, 99, 12][index] ?? 0,
  ...(index === 3 ? { MapPiecesUnavailable: 2 } : {}),
}))
const today = Date.parse('2026-12-20T12:00:00+01:00')

describe('the sums of the totals over a period (005 contracts/totals-sums.md, research R1)', () => {
  it('refuses under 7 days', () => {
    expect(minimumSumDays).toBe(7)
  })

  it('gives one sum per kind present, the number of dates and the highest daily number of provider requests', () => {
    expect(totalsSumsOf(eightDays, firstEightDays)).toEqual({
      outcome: TotalsSumsOutcome.Sums,
      period: firstEightDays,
      days: 8,
      sums: new Map([
        [TotalKind.NearbyBoardsAnswered, 108],
        [TotalKind.ProviderRequestsSent, 434],
        [TotalKind.MapPiecesUnavailable, 2],
      ]),
      highestDailyProviderRequests: 140,
    })
  })

  it('counts only the dates inside the period, the highest day included', () => {
    const fourteenDays = recordOf({
      ...daysFrom(1, 7, () => ({ ProviderRequestsSent: 1000, SearchesAnswered: 50 })),
      ...daysFrom(8, 7, (index) => ({ ProviderRequestsSent: 10 + index })),
    })

    expect(totalsSumsOf(fourteenDays, { firstDay: '2026-12-08', lastDay: '2026-12-14' })).toEqual({
      outcome: TotalsSumsOutcome.Sums,
      period: { firstDay: '2026-12-08', lastDay: '2026-12-14' },
      days: 7,
      sums: new Map([[TotalKind.ProviderRequestsSent, 91]]),
      highestDailyProviderRequests: 16,
    })
  })

  it('gives a highest day of zero when no provider request was sent', () => {
    const quiet = weekOf(7, () => ({ SearchesAnswered: 1 }))

    expect(totalsSumsOf(quiet, { firstDay: '2026-12-01', lastDay: '2026-12-07' })).toMatchObject({
      highestDailyProviderRequests: 0,
    })
  })

  it('takes a period holding exactly 7 dates', () => {
    expect(
      totalsSumsOf(
        weekOf(7, () => ({ SearchesAnswered: 1 })),
        { firstDay: '2026-12-01', lastDay: '2026-12-07' },
      ).outcome,
    ).toBe(TotalsSumsOutcome.Sums)
  })

  it.each([0, 1, 6])('refuses a period holding %i dates, and then gives nothing of it', (days) => {
    expect(
      totalsSumsOf(
        weekOf(days, () => ({ ProviderRequestsSent: 1234 })),
        { firstDay: '2026-12-01', lastDay: '2026-12-10' },
      ),
    ).toEqual({ outcome: TotalsSumsOutcome.TooFewDays })
  })

  it('refuses a period whose dates with counts are fewer than 7, however long the record', () => {
    const record = recordOf({
      ...daysFrom(1, 10, () => ({ ProviderRequestsSent: 5 })),
      ...daysFrom(20, 3, () => ({ ProviderRequestsSent: 5 })),
    })

    expect(totalsSumsOf(record, { firstDay: '2026-12-14', lastDay: '2026-12-22' })).toEqual({
      outcome: TotalsSumsOutcome.TooFewDays,
    })
  })
})

describe('the period given to the command', () => {
  it('reads two Zurich dates, both included', () => {
    expect(periodOf(['2026-12-07', '2026-12-13'], today)).toEqual({
      outcome: PeriodOutcome.Period,
      period: { firstDay: '2026-12-07', lastDay: '2026-12-13' },
    })
  })

  it.each([
    [[]],
    [['2026-12-07']],
    [['2026-12-07', '2026-12-13', '2026-12-14']],
    [['2026-12-07', 'yesterday']],
    [['2026-13-01', '2026-13-09']],
    [['2026-02-28', '2026-02-30']],
    [['7.12.2026', '13.12.2026']],
  ])('asks for a period when the arguments are %j', (argumentsGiven) => {
    expect(periodOf(argumentsGiven, today)).toEqual({ outcome: PeriodOutcome.Missing })
  })

  it.each([
    ['six days', '2026-12-07', '2026-12-12'],
    ['a last day before the first', '2026-12-13', '2026-12-07'],
    ['a last day that is today', '2026-12-14', '2026-12-20'],
    ['a last day after today', '2026-12-15', '2026-12-21'],
  ])('refuses %s', (_case, firstDay, lastDay) => {
    expect(periodOf([firstDay, lastDay], today)).toEqual({ outcome: PeriodOutcome.TooShort })
  })

  it('waits, in Zurich time, until the totals of the last day were written: past midnight and the hourly write', () => {
    const justBeforeMidnight = Date.parse('2026-12-20T23:59:00+01:00')
    const beforeTheHourlyWrite = Date.parse('2026-12-21T01:04:00+01:00')
    const afterTheHourlyWrite = Date.parse('2026-12-21T01:06:00+01:00')

    expect(periodOf(['2026-12-14', '2026-12-20'], justBeforeMidnight).outcome).toBe(PeriodOutcome.TooShort)
    expect(periodOf(['2026-12-14', '2026-12-20'], beforeTheHourlyWrite).outcome).toBe(PeriodOutcome.TooShort)
    expect(periodOf(['2026-12-14', '2026-12-20'], afterTheHourlyWrite).outcome).toBe(PeriodOutcome.Period)
  })

  it('reads the Zurich day, not the UTC one, at the end of the hourly margin', () => {
    const zurichAfterMarginUtcBefore = Date.parse('2026-12-21T00:06:00Z')

    expect(periodOf(['2026-12-14', '2026-12-20'], zurichAfterMarginUtcBefore).outcome).toBe(PeriodOutcome.Period)
  })
})

describe('the printed sums', () => {
  it('holds the period, kinds, its labels and whole numbers: no other date, no single day but the highest', () => {
    const printed = printedSums(totalsSumsOf(eightDays, firstEightDays))

    expect(printed.split('\n')).toEqual([
      'period 2026-12-01 2026-12-08',
      'days 8',
      'NearbyBoardsAnswered 108',
      'ProviderRequestsSent 434',
      'MapPiecesUnavailable 2',
      'highest daily ProviderRequestsSent 140',
    ])
    expect(printed.split('\n').slice(1).join('\n')).not.toMatch(/2026|-12-|\d+:\d+/)
  })

  it('prints a refusal that holds nothing of the file', () => {
    const printed = printedSums(
      totalsSumsOf(
        weekOf(6, () => ({ ProviderRequestsSent: 1234 })),
        { firstDay: '2026-12-01', lastDay: '2026-12-10' },
      ),
    )

    expect(printed).toBe('The totals hold fewer than 7 days in this period: no sums.')
    expect(printed).not.toMatch(/1234|6|2026/)
  })

  const refusalLines: [PeriodRefusal, string][] = [
    [PeriodOutcome.Missing, 'Give the period: totals-sums <first-day> <last-day>.'],
    [PeriodOutcome.TooShort, 'The period must span at least 7 whole days, ended over an hour ago: no sums.'],
  ]

  it.each(refusalLines)('prints the refusal of a %s period', (outcome, line) => {
    expect(printedPeriodRefusal(outcome)).toBe(line)
  })
})
