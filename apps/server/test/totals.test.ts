import { describe, expect, it } from 'vitest'
import {
  counted,
  keptDays,
  parsedTotals,
  recentDays,
  TotalKind,
  totalsFileSchema,
  writtenForm,
} from '../src/totals/totals.ts'
import { dayKeyOf } from '../src/swiss-day.ts'
import { recordOf } from './support/totals.ts'

const noon = Date.parse('2026-12-10T12:00:00+01:00')

describe('TotalKind (004 data-model "Totals")', () => {
  it('is the closed set of the twelve kinds of the table', () => {
    expect(Object.values(TotalKind)).toEqual([
      'NearbyBoardsAnswered',
      'StopBoardsAnswered',
      'SearchesAnswered',
      'MapStopsAnswered',
      'MapPiecesAnswered',
      'ProviderRequestsSent',
      'ProviderRefusals',
      'StopsFromKeptCopy',
      'MapPiecesFromDisk',
      'MapPiecesFirstFetched',
      'MapPiecesRefreshed',
      'MapPiecesUnavailable',
    ])
  })
})

describe('the day of a count (004 data-model "Totals": the date in Europe/Zurich)', () => {
  it.each([
    ['2026-12-10T23:59:59+01:00', '2026-12-10'],
    ['2026-12-11T00:00:00+01:00', '2026-12-11'],
    ['2026-12-10T23:30:00Z', '2026-12-11'],
    ['2027-03-27T23:59:59+01:00', '2027-03-27'],
    ['2027-03-28T00:00:00+01:00', '2027-03-28'],
    ['2027-03-28T23:59:59+02:00', '2027-03-28'],
    ['2027-03-29T00:00:00+02:00', '2027-03-29'],
    ['2027-10-30T23:59:59+02:00', '2027-10-30'],
    ['2027-10-31T00:00:00+02:00', '2027-10-31'],
    ['2027-10-31T23:59:59+01:00', '2027-10-31'],
    ['2027-11-01T00:00:00+01:00', '2027-11-01'],
  ])('puts %s on %s', (time, dayKey) => {
    expect(dayKeyOf(Date.parse(time))).toBe(dayKey)
  })
})

describe('counting (004 data-model "Totals": count(kind) adds one to today)', () => {
  it('adds exactly one to the count of that kind today, and nothing to any other kind or day', () => {
    const before = recordOf({ '2026-12-09': { NearbyBoardsAnswered: 4 }, '2026-12-10': { NearbyBoardsAnswered: 2 } })

    const after = counted(before, TotalKind.NearbyBoardsAnswered, noon)

    expect(after).toEqual(
      recordOf({ '2026-12-09': { NearbyBoardsAnswered: 4 }, '2026-12-10': { NearbyBoardsAnswered: 3 } }),
    )
    expect(before).toEqual(
      recordOf({ '2026-12-09': { NearbyBoardsAnswered: 4 }, '2026-12-10': { NearbyBoardsAnswered: 2 } }),
    )
  })

  it('starts a kind and a day at one', () => {
    expect(counted(new Map(), TotalKind.MapPiecesFromDisk, noon)).toEqual(
      recordOf({ '2026-12-10': { MapPiecesFromDisk: 1 } }),
    )
  })

  it('counts 23:59 and 00:00 Swiss time on two days', () => {
    const late = counted(new Map(), TotalKind.SearchesAnswered, Date.parse('2026-12-10T23:59:00+01:00'))
    const both = counted(late, TotalKind.SearchesAnswered, Date.parse('2026-12-11T00:00:00+01:00'))

    expect(both).toEqual(recordOf({ '2026-12-10': { SearchesAnswered: 1 }, '2026-12-11': { SearchesAnswered: 1 } }))
  })
})

describe('the days kept (004 data-model "Totals": today and the 364 days before it)', () => {
  it('keeps 365 days at most', () => {
    expect(keptDays).toBe(365)
  })

  it('keeps today and the 364 days before it, and drops the day before them and any day ahead', () => {
    const record = recordOf({
      '2025-12-10': { ProviderRequestsSent: 1 },
      '2025-12-11': { ProviderRequestsSent: 2 },
      '2026-12-10': { ProviderRequestsSent: 3 },
      '2026-12-11': { ProviderRequestsSent: 4 },
    })

    expect([...recentDays(record, noon).keys()]).toEqual(['2025-12-11', '2026-12-10'])
  })

  it('writes out only the days kept', () => {
    const record = recordOf({ '2025-12-10': { ProviderRequestsSent: 1 }, '2026-12-10': { ProviderRequestsSent: 3 } })

    expect(Object.keys(writtenForm(record, noon).days)).toEqual(['2026-12-10'])
  })

  it('keeps 365 days across the clock change of March', () => {
    const march = Date.parse('2027-03-28T12:00:00+02:00')
    const record = recordOf({ '2026-03-28': { SearchesAnswered: 1 }, '2026-03-29': { SearchesAnswered: 1 } })

    expect([...recentDays(record, march).keys()]).toEqual(['2026-03-29'])
  })
})

describe('the written form (004 contracts/totals-file.md)', () => {
  const record = recordOf({
    '2026-12-09': { NearbyBoardsAnswered: 42, ProviderRequestsSent: 118 },
    '2026-12-10': { MapPiecesAnswered: 252, MapPiecesFromDisk: 240, MapPiecesUnavailable: 1 },
  })

  it('passes the contract: schemaVersion 1, dates, kinds of the enum, whole numbers of at least one', () => {
    const written = writtenForm(record, noon)

    expect(totalsFileSchema.parse(written)).toEqual(written)
    expect(written).toEqual({
      schemaVersion: 1,
      days: {
        '2026-12-09': { NearbyBoardsAnswered: 42, ProviderRequestsSent: 118 },
        '2026-12-10': { MapPiecesAnswered: 252, MapPiecesFromDisk: 240, MapPiecesUnavailable: 1 },
      },
    })
  })

  it('reads back as the record it was written from', () => {
    expect(parsedTotals(JSON.stringify(writtenForm(record, noon)))).toEqual(record)
  })

  it.each([
    ['an unknown kind', { schemaVersion: 1, days: { '2026-12-10': { NearbyBoardsAnswered: 1, Positions: 2 } } }],
    ['a negative number', { schemaVersion: 1, days: { '2026-12-10': { NearbyBoardsAnswered: -1 } } }],
    ['a zero', { schemaVersion: 1, days: { '2026-12-10': { NearbyBoardsAnswered: 0 } } }],
    ['a number that is not whole', { schemaVersion: 1, days: { '2026-12-10': { NearbyBoardsAnswered: 1.5 } } }],
    ['a day that is not a date', { schemaVersion: 1, days: { '2026-12-10T10:00': { NearbyBoardsAnswered: 1 } } }],
    ['another schema version', { schemaVersion: 2, days: {} }],
    ['a member more', { schemaVersion: 1, days: {}, firstRequestAt: '2026-12-10T10:00:00Z' }],
    ['another shape', [{ day: '2026-12-10', kind: 'NearbyBoardsAnswered', count: 1 }]],
  ])('refuses a file with %s, whole', (_case, file) => {
    expect(parsedTotals(JSON.stringify(file))).toBeUndefined()
  })

  it('refuses a file that is not JSON', () => {
    expect(parsedTotals('{"schemaVersion": 1,')).toBeUndefined()
  })
})
