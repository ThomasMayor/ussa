import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lineColourSchema, never } from '@nearby-departures/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  downloadedTpgColourCopy,
  savedTpgColourCopy,
  TpgColourCopyOutcome,
  tpgColourCopyOf,
} from '../scripts/tpg-colour-copy.ts'
import {
  DeliveredColourCopyOutcome,
  type DeliveredColourCopyResult,
  deliveredColourCopySchema,
  readDeliveredColourCopy,
} from '../src/line-colours/delivered-colour-copy.ts'
import { tpgLinesUrl } from '../src/line-colours/tpg-lines-download.ts'
import { parseTpgLines, TpgLinesOutcome } from '../src/line-colours/tpg-lines-parse.ts'

const linesPage = await readFile(join(import.meta.dirname, 'fixtures', 'tpg-lignes.html'), 'utf8')
const checkedInCopy = join(import.meta.dirname, '..', 'data', 'tpg-line-colours.json')

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'nearby-departures-colour-copy-'))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

function problemOf(result: DeliveredColourCopyResult): string {
  switch (result.outcome) {
    case DeliveredColourCopyOutcome.Read:
      throw new Error('expected no copy, got one')
    case DeliveredColourCopyOutcome.Unusable:
      return result.problem
    default:
      return never(result)
  }
}

function serving(page: string, status = 200) {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(page, { status })))
}

function parsedColours(page: string): ReadonlyMap<string, string> {
  const parsed = parseTpgLines(page)
  if (parsed.outcome !== TpgLinesOutcome.Parsed) {
    throw new Error(`the page of the tests does not parse: ${parsed.reason}`)
  }

  return parsed.colours
}

describe('building the delivered copy (004 research R15, FR-005a)', () => {
  it('turns a downloaded page into a copy with the date it was given and the lines the parser finds', () => {
    const built = tpgColourCopyOf(linesPage, '2026-11-21')

    if (built.outcome !== TpgColourCopyOutcome.Built) {
      throw new Error(`expected a copy, got ${built.reason}`)
    }

    expect(deliveredColourCopySchema.parse(built.copy)).toEqual(built.copy)
    expect(built.copy.fetchedOn).toBe('2026-11-21')
    expect(new Map(Object.entries(built.copy.colours))).toEqual(parsedColours(linesPage))
  })

  it.each(['<html>Maintenance</html>', linesPage.slice(0, 2_000)])('refuses a page the parser refuses', (page) => {
    expect(tpgColourCopyOf(page, '2026-11-21')).toMatchObject({ outcome: TpgColourCopyOutcome.Refused })
  })

  it.each(['21.11.2026', '2026-11-31', '2026-13-01', '', 'today'])('refuses the date %j', (fetchedOn) => {
    expect(tpgColourCopyOf(linesPage, fetchedOn)).toMatchObject({ outcome: TpgColourCopyOutcome.Refused })
  })
})

describe('refreshing the delivered copy from the laptop (docs/debt.md D53, owner decision of 2026-12-04)', () => {
  const lateEveningInZurich = Date.UTC(2026, 11, 16, 23, 30)

  it.each([
    ['late on 16 December', Date.UTC(2026, 11, 16, 23, 30), '2026-12-17'],
    ['before midnight in summer time', Date.UTC(2027, 5, 30, 21, 59), '2027-06-30'],
    ['at midnight in summer time', Date.UTC(2027, 5, 30, 22, 0), '2027-07-01'],
  ])(
    "asks the TPG lines page under the server's own name and dates the copy with the day in Zurich, %s",
    async (_case, now, fetchedOn) => {
      const fetchFunction = serving(linesPage)

      const built = await downloadedTpgColourCopy(fetchFunction, now)

      expect(fetchFunction).toHaveBeenCalledTimes(1)
      expect(fetchFunction.mock.calls[0]?.[0]).toBe(tpgLinesUrl)
      expect(new Headers(fetchFunction.mock.calls[0]?.[1]?.headers).get('User-Agent')).toBe('nearby-departures')
      expect(built).toMatchObject({ outcome: TpgColourCopyOutcome.Built, copy: { fetchedOn } })
    },
  )

  it('gives no copy, and the reason, when tpg.ch refuses', async () => {
    expect(await downloadedTpgColourCopy(serving('blocked', 403), lateEveningInZurich)).toEqual({
      outcome: TpgColourCopyOutcome.Refused,
      reason: 'TPG lines page download failed with HTTP 403',
    })
  })

  it('gives no copy when the page answered is not the lines page', async () => {
    expect(await downloadedTpgColourCopy(serving('<html>Challenge</html>'), lateEveningInZurich)).toMatchObject({
      outcome: TpgColourCopyOutcome.Refused,
    })
  })

  it('writes a built copy as the server reads it, and says how many lines of which day', async () => {
    const path = join(directory, 'copy.json')
    const built = tpgColourCopyOf(linesPage, '2026-12-17')

    const saving = await savedTpgColourCopy(built, path)
    const read = await readDeliveredColourCopy(path)

    expect(saving.outcome).toBe(TpgColourCopyOutcome.Built)
    expect(saving.message).toBe(`${String(parsedColours(linesPage).size)} TPG lines of 2026-12-17 written to ${path}`)
    expect(read).toEqual({
      outcome: DeliveredColourCopyOutcome.Read,
      fetchedOn: '2026-12-17',
      colours: parsedColours(linesPage),
    })
    expect((await readFile(path, 'utf8')).endsWith('}\n')).toBe(true)
  })

  it('writes nothing for a refused copy', async () => {
    const path = join(directory, 'copy.json')

    const saving = await savedTpgColourCopy({ outcome: TpgColourCopyOutcome.Refused, reason: 'no lines' }, path)

    expect(saving).toEqual({ outcome: TpgColourCopyOutcome.Refused, message: 'No copy written: no lines' })
    await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('reading the delivered copy (004 data-model "The delivered TPG colour copy")', () => {
  it('reads a valid copy as its date and its colours by line code', async () => {
    const path = join(directory, 'copy.json')
    await writeFile(path, JSON.stringify({ fetchedOn: '2026-11-21', colours: { '12': '#F5A300', D: '#0A0B0C' } }))

    expect(await readDeliveredColourCopy(path)).toEqual({
      outcome: DeliveredColourCopyOutcome.Read,
      fetchedOn: '2026-11-21',
      colours: new Map([
        ['12', '#F5A300'],
        ['D', '#0A0B0C'],
      ]),
    })
  })

  it.each([
    ['not JSON', 'not json'],
    ['without a date', JSON.stringify({ colours: { '12': '#F5A300' } })],
    ['with an impossible date', JSON.stringify({ fetchedOn: '2026-02-30', colours: { '12': '#F5A300' } })],
    ['with a colour that is not #RRGGBB', JSON.stringify({ fetchedOn: '2026-11-21', colours: { '12': 'orange' } })],
    ['in lower case', JSON.stringify({ fetchedOn: '2026-11-21', colours: { '12': '#f5a300' } })],
    ['without a line', JSON.stringify({ fetchedOn: '2026-11-21', colours: {} })],
    ['with a line without a code', JSON.stringify({ fetchedOn: '2026-11-21', colours: { '': '#F5A300' } })],
    ['with a member more', JSON.stringify({ fetchedOn: '2026-11-21', colours: { '12': '#F5A300' }, logo: 'x' })],
  ])('gives no copy and one problem, never a crash, for a file %s', async (_case, content) => {
    const path = join(directory, 'copy.json')
    await writeFile(path, content)

    expect(problemOf(await readDeliveredColourCopy(path))).toMatch(/^delivered TPG colour copy unusable: /)
  })

  it('gives no copy and one problem for a missing file', async () => {
    expect(problemOf(await readDeliveredColourCopy(join(directory, 'missing.json')))).toMatch(
      /^delivered TPG colour copy unusable: /,
    )
  })

  it('gives no copy and one problem for an unreadable file', async () => {
    expect(problemOf(await readDeliveredColourCopy(directory))).toMatch(/^delivered TPG colour copy unusable: /)
  })
})

describe('the checked-in copy apps/server/data/tpg-line-colours.json (004 T014)', () => {
  it('passes the schema, holds lines with #RRGGBB colours, and is dated on a real day not in the future', async () => {
    const read = await readDeliveredColourCopy(checkedInCopy)

    if (read.outcome !== DeliveredColourCopyOutcome.Read) {
      throw new Error(`the checked-in copy is unusable: ${read.problem}`)
    }

    expect(read.colours.size).toBeGreaterThan(0)

    for (const colour of read.colours.values()) {
      expect(lineColourSchema.safeParse(colour).success).toBe(true)
    }

    expect(Date.parse(`${read.fetchedOn}T00:00:00Z`)).toBeLessThanOrEqual(Date.now())
  })
})
