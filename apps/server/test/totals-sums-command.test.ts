import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { totalsFileName } from '../src/totals/totals-store.ts'
import { totalsSumsArgument, totalsSumsReport } from '../src/totals/totals-sums-command.ts'

const now = Date.parse('2026-12-10T12:00:00+01:00')

let dataDirectory: string

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-totals-sums-'))
})

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true })
})

function daysOf(count: number): Record<string, Record<string, number>> {
  return Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `2026-12-${String(index + 1).padStart(2, '0')}`,
      { ProviderRequestsSent: 10 * (index + 1) },
    ]),
  )
}

describe('the totals-sums command of the server (005 contracts/totals-sums.md)', () => {
  const firstEightDays = ['2026-12-01', '2026-12-08']

  it('is started with the argument totals-sums, then the period', () => {
    expect(totalsSumsArgument).toBe('totals-sums')
  })

  it('prints the sums of the period and ends well, writing nothing', async () => {
    const path = join(dataDirectory, totalsFileName)
    await writeFile(path, JSON.stringify({ schemaVersion: 1, days: daysOf(8) }))
    const before = await stat(path)

    expect(await totalsSumsReport(dataDirectory, firstEightDays, now)).toEqual({
      text: 'period 2026-12-01 2026-12-08\ndays 8\nProviderRequestsSent 360\nhighest daily ProviderRequestsSent 80',
      exitCode: 0,
    })
    expect(await readdir(dataDirectory)).toEqual([totalsFileName])
    expect((await stat(path)).mtimeMs).toBe(before.mtimeMs)
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ schemaVersion: 1, days: daysOf(8) })
  })

  it('sums only the days of the period and of the last year, leaving out an older day the file still holds', async () => {
    await writeFile(
      join(dataDirectory, totalsFileName),
      JSON.stringify({ schemaVersion: 1, days: { '2025-12-08': { ProviderRequestsSent: 1000 }, ...daysOf(9) } }),
    )

    expect(await totalsSumsReport(dataDirectory, ['2025-12-01', '2026-12-08'], now)).toEqual({
      text: 'period 2025-12-01 2026-12-08\ndays 8\nProviderRequestsSent 360\nhighest daily ProviderRequestsSent 80',
      exitCode: 0,
    })
  })

  it('refuses a period holding fewer than 7 dates, printing nothing of it', async () => {
    await writeFile(join(dataDirectory, totalsFileName), JSON.stringify({ schemaVersion: 1, days: daysOf(6) }))

    expect(await totalsSumsReport(dataDirectory, firstEightDays, now)).toEqual({
      text: 'The totals hold fewer than 7 days in this period: no sums.',
      exitCode: 1,
    })
  })

  it('refuses when no totals are kept yet, and creates no file', async () => {
    expect(await totalsSumsReport(dataDirectory, firstEightDays, now)).toEqual({
      text: 'The totals hold fewer than 7 days in this period: no sums.',
      exitCode: 1,
    })
    expect(await readdir(dataDirectory)).toEqual([])
  })

  it.each([
    [[], 'Give the period: totals-sums <first-day> <last-day>.'],
    [['2026-12-01'], 'Give the period: totals-sums <first-day> <last-day>.'],
    [['2026-12-01', '2026-12-06'], 'The period must span at least 7 whole days, ended over an hour ago: no sums.'],
    [['2026-12-04', '2026-12-10'], 'The period must span at least 7 whole days, ended over an hour ago: no sums.'],
  ])('refuses the period %j before reading the file, printing nothing of it', async (period, line) => {
    await writeFile(join(dataDirectory, totalsFileName), JSON.stringify({ schemaVersion: 1, days: daysOf(8) }))

    expect(await totalsSumsReport(dataDirectory, period, now)).toEqual({ text: line, exitCode: 1 })
  })

  it.each([
    ['refused', async () => writeFile(join(dataDirectory, totalsFileName), '{"schemaVersion": 1, "days": [] }')],
    ['unreadable', async () => mkdir(join(dataDirectory, totalsFileName))],
  ])('refuses a file that is %s, naming no path', async (_case, arrange) => {
    await arrange()

    const report = await totalsSumsReport(dataDirectory, firstEightDays, now)

    expect(report).toEqual({ text: 'The totals file could not be read: no sums.', exitCode: 1 })
    expect(report.text).not.toContain(dataDirectory)
  })
})
