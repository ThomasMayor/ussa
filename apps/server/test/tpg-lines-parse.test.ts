import { never } from '@nearby-departures/core'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import tpgLineColours from '../../../docs/research/data-tpg-line-colours.json' with { type: 'json' }
import { downloadTpgLines, tpgLinesUrl } from '../src/line-colours/tpg-lines-download.ts'
import { parseTpgLines, TpgLinesOutcome, type TpgLinesResult } from '../src/line-colours/tpg-lines-parse.ts'

const linesPage = await readFile(join(import.meta.dirname, 'fixtures', 'tpg-lignes.html'), 'utf8')

type FetchFunction = typeof fetch

function parsedOf(result: TpgLinesResult): { colours: ReadonlyMap<string, string>; skippedLines: readonly string[] } {
  switch (result.outcome) {
    case TpgLinesOutcome.Parsed:
      return result
    case TpgLinesOutcome.Invalid:
      throw new Error(`Expected colours, got: ${result.reason}`)
    default:
      return never(result)
  }
}

function coloursOf(result: TpgLinesResult): ReadonlyMap<string, string> {
  return parsedOf(result).colours
}

function reasonOf(result: TpgLinesResult): string {
  switch (result.outcome) {
    case TpgLinesOutcome.Parsed:
      throw new Error(`Expected a rejection, got ${String(result.colours.size)} lines`)
    case TpgLinesOutcome.Invalid:
      return result.reason
    default:
      return never(result)
  }
}

function pageWithTable(table: string): string {
  return `<html><body><script>var sens='aller', lignes=${table},couleurParDefaut='#AAA';</script></body></html>`
}

function line(code: string, colour: string, terminus = 'Genève, Rive'): string {
  return `${JSON.stringify(code)}:{"type":"autobus","couleur":{"classes":"blanc line-logo oblongue","color":${JSON.stringify(colour)}},"terminusAller":${JSON.stringify(terminus)}}`
}

describe('parseTpgLines over a page built like the one of TPG (FR-011a, research R16)', () => {
  it('reads the 93 lines and their colours, as in the research snapshot, skipping none', () => {
    const { colours, skippedLines } = parsedOf(parseTpgLines(linesPage))
    expect(skippedLines).toEqual([])
    const expected = Object.entries(tpgLineColours.lines).map(([code, { background }]) => [code, background])
    expect([...colours.entries()].sort()).toEqual(expected.sort())
  })

  it.each([
    ['12', '#F5A300'],
    ['14', '#5A1E82'],
    ['G+', '#000000'],
    ['E+', '#000000'],
    ['A', '#FF7E00'],
    ['61', '#F5B5D2'],
  ])('gives line %s the colour %s', (code, colour) => {
    expect(coloursOf(parseTpgLines(linesPage)).get(code)).toBe(colour)
  })

  it('writes every colour as an upper-case #RRGGBB, whatever the case of the page', () => {
    const colours = coloursOf(parseTpgLines(linesPage.replace('"#5A1E82"', '"#5a1e82"')))
    expect(colours.get('1')).toBe('#5A1E82')
    for (const colour of colours.values()) {
      expect(colour).toMatch(/^#[0-9A-F]{6}$/)
    }
  })

  it('keeps a closing brace after an escaped quote inside a text', () => {
    const table = `{${line('1', '#5A1E82', 'A "}" B')},${line('2', '#D2DB4A', '}}')}}`
    const colours = coloursOf(parseTpgLines(pageWithTable(table), { minimumLines: 2 }))
    expect(colours.get('2')).toBe('#D2DB4A')
  })

  it('keeps braces and escaped quotes inside the texts of a line', () => {
    const table = `{${line('1', '#5A1E82', 'Gen\\u00e8ve, "Rive" {haut}')},${line('2', '#D2DB4A')}}`
    const colours = coloursOf(parseTpgLines(pageWithTable(table), { minimumLines: 2 }))
    expect([...colours.entries()]).toEqual([
      ['1', '#5A1E82'],
      ['2', '#D2DB4A'],
    ])
  })
})

describe('parseTpgLines skips a malformed line and keeps the others (owner decision of 2026-11-22)', () => {
  it.each(['#AAA', 'red', '#5A1E8', '#5A1E82FF', '', '#\uFB00a300'])(
    'skips a line whose colour %j is not #RRGGBB',
    (colour) => {
      const table = `{${line('1', '#5A1E82')},${line('2', colour)},${line('3', '#D2DB4A')}}`
      const { colours, skippedLines } = parsedOf(parseTpgLines(pageWithTable(table), { minimumLines: 2 }))
      expect([...colours.keys()]).toEqual(['1', '3'])
      expect(skippedLines).toEqual([expect.stringContaining('line "2"')])
    },
  )

  it('skips a line without a colour, and a line without a code', () => {
    const table = `{${line('1', '#5A1E82')},"2":{"type":"autobus","couleur":{"classes":"blanc"}},${line('', '#D2DB4A')}}`
    const { colours, skippedLines } = parsedOf(parseTpgLines(pageWithTable(table), { minimumLines: 1 }))
    expect([...colours.keys()]).toEqual(['1'])
    expect(skippedLines).toHaveLength(2)
  })

  it('quotes at most 40 characters of the page in a reason', () => {
    const longCode = 'x'.repeat(5_000)
    const table = `{${line('1', '#5A1E82')},${line(longCode, 'not a colour')}}`
    const { skippedLines } = parsedOf(parseTpgLines(pageWithTable(table), { minimumLines: 1 }))
    expect(skippedLines[0]?.length).toBeLessThan(120)
  })

  it('counts only the valid lines against the plausible minimum', () => {
    const table = `{${line('1', '#5A1E82')},${line('2', 'red')}}`
    expect(reasonOf(parseTpgLines(pageWithTable(table), { minimumLines: 2 }))).toContain('1 lines')
  })

  it('finds the line table after an earlier, unrelated "lignes =" in the page', () => {
    const page = `<script>var lignes = {};</script>${linesPage}`
    expect(coloursOf(parseTpgLines(page)).size).toBe(93)
  })
})

describe('parseTpgLines rejections (FR-011a: a bad list never replaces a good one)', () => {
  const smallTable = `{${line('1', '#5A1E82')},${line('2', '#D2DB4A')}}`

  it('rejects a page without the line table', () => {
    expect(reasonOf(parseTpgLines('<html><body>Maintenance</body></html>'))).toContain('no line table')
  })

  it('rejects a table cut short', () => {
    const cut = linesPage.slice(0, linesPage.indexOf('"18":'))
    expect(reasonOf(parseTpgLines(cut))).toContain('not closed')
  })

  it('rejects a table that is not JSON', () => {
    expect(reasonOf(parseTpgLines(pageWithTable(`{${line('1', '#5A1E82')},}`), { minimumLines: 1 }))).toContain(
      'not JSON',
    )
  })

  it('rejects a table with fewer lines than plausible', () => {
    expect(reasonOf(parseTpgLines(pageWithTable(smallTable)))).toContain('2 lines')
    expect(parseTpgLines(pageWithTable(smallTable), { minimumLines: 2 }).outcome).toBe(TpgLinesOutcome.Parsed)
  })
})

describe('downloadTpgLines (research R16)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function serving(body: string, init: ResponseInit = {}) {
    return vi.fn<FetchFunction>(() => Promise.resolve(new Response(body, init)))
  }

  it('fetches the TPG lines page with the app user agent', async () => {
    const fetchFunction = serving(linesPage)
    expect(await downloadTpgLines(fetchFunction)).toBe(linesPage)
    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe(tpgLinesUrl)
    expect(tpgLinesUrl).toBe('https://www.tpg.ch/fr/lignes')
    expect(new Headers(init?.headers).get('user-agent')).toBe('nearby-departures')
  })

  it('fails on an HTTP error', async () => {
    await expect(downloadTpgLines(serving('', { status: 503 }))).rejects.toThrow('HTTP 503')
  })

  it('refuses a page larger than the size limit, declared or not', async () => {
    const declared = serving(linesPage, { headers: { 'content-length': '2000' } })
    await expect(downloadTpgLines(declared, { maximumBytes: 1000 })).rejects.toThrow('larger than')
    await expect(downloadTpgLines(serving(linesPage), { maximumBytes: 1000 })).rejects.toThrow('larger than')
  })

  it('refuses a page that declares a size above the limit, before reading it', async () => {
    const declared = serving('<html></html>', { headers: { 'content-length': '2000' } })
    await expect(downloadTpgLines(declared, { maximumBytes: 1000 })).rejects.toThrow('larger than')
  })

  function hanging(): FetchFunction {
    return (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'))
        })
      })
  }

  it('gives up after its timeout', async () => {
    vi.useFakeTimers()
    const download = downloadTpgLines(hanging(), { timeoutMilliseconds: 5_000 })
    const settled = expect(download).rejects.toThrow('aborted')
    await vi.advanceTimersByTimeAsync(5_000)
    await settled
  })

  it('stops when its caller aborts', async () => {
    const controller = new AbortController()
    const download = downloadTpgLines(hanging(), { signal: controller.signal })
    controller.abort()
    await expect(download).rejects.toThrow('aborted')
  })
})
