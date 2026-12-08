import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tpgOperatorId } from '@nearby-departures/ojp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createLineColours,
  type LineColours,
  lineColoursRefreshMilliseconds,
  lineColoursRetryMilliseconds,
} from '../src/line-colours/line-colours.ts'
import { tpgLinesUrl } from '../src/line-colours/tpg-lines-download.ts'

const linesPage = await readFile(join(import.meta.dirname, 'fixtures', 'tpg-lignes.html'), 'utf8')
const repaintedPage = linesPage.replace('"color":"#F5A300"', '"color":"#123456"')
const cachedPageName = 'tpg-lines.html'
const cachedMetaName = 'tpg-lines.meta.json'
const day = 24 * 60 * 60_000
const start = Date.parse('2026-11-22T10:00:00+01:00')

type FetchFunction = typeof fetch

function serving(page: string, status = 200) {
  return vi.fn<FetchFunction>(() => Promise.resolve(new Response(page, { status })))
}

function abortable(): FetchFunction {
  return (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'))
      })
    })
}

let dataDirectory: string
let store: LineColours | undefined
let problems: string[]

function storeWith(fetchFunction: FetchFunction, deliveredCopy?: ReadonlyMap<string, string>): LineColours {
  store = createLineColours({
    dataDirectory,
    fetch: fetchFunction,
    onProblem: (problem) => problems.push(problem),
    ...(deliveredCopy === undefined ? {} : { deliveredCopy }),
  })
  return store
}

const deliveredCopy: ReadonlyMap<string, string> = new Map([
  ['12', '#ABCDEF'],
  ['D', '#0A0B0C'],
])

async function cache(page: string, fetchedAt: number | undefined): Promise<void> {
  await writeFile(join(dataDirectory, cachedPageName), page)
  if (fetchedAt !== undefined) {
    await writeFile(join(dataDirectory, cachedMetaName), JSON.stringify({ fetchedAt }))
  }
}

beforeEach(async () => {
  problems = []
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-line-colours-'))
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(start)
})

afterEach(async () => {
  await store?.stop()
  store = undefined
  vi.useRealTimers()
  await rm(dataDirectory, { recursive: true, force: true })
})

describe('line colours loading (FR-011a, data-model LineColours)', () => {
  it('uses a cached copy younger than 7 days without downloading', async () => {
    await cache(linesPage, start - 6 * day)
    const fetchFunction = serving(repaintedPage)
    const colours = storeWith(fetchFunction)
    await colours.start()

    expect(fetchFunction).not.toHaveBeenCalled()
    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
  })

  it('downloads the TPG page when there is no cached copy, and caches it without a temporary file', async () => {
    const fetchFunction = serving(linesPage)
    const colours = storeWith(fetchFunction)
    await colours.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    expect(fetchFunction.mock.calls[0]?.[0]).toBe(tpgLinesUrl)
    expect(colours.colourOf(tpgOperatorId, '14')).toBe('#5A1E82')
    expect(await readFile(join(dataDirectory, cachedPageName), 'utf8')).toBe(linesPage)
    expect(JSON.parse(await readFile(join(dataDirectory, cachedMetaName), 'utf8'))).toEqual({ fetchedAt: start })
    expect((await readdir(dataDirectory)).sort()).toEqual([cachedPageName, cachedMetaName])
  })

  it.each([
    ['7 days old', linesPage, start - 7 * day],
    ['without its download time', linesPage, undefined],
    ['unusable', '<html>Maintenance</html>', start - day],
    ['dated in the future', linesPage, start + 30 * day],
  ])('downloads a new copy when the cached one is %s', async (_case, page, fetchedAt) => {
    await cache(page, fetchedAt)
    const fetchFunction = serving(repaintedPage)
    const colours = storeWith(fetchFunction)
    await colours.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#123456')
  })

  it('keeps the colours of a cached page whose download time is unreadable, and tries a new download', async () => {
    await writeFile(join(dataDirectory, cachedPageName), linesPage)
    await writeFile(join(dataDirectory, cachedMetaName), 'not json')
    const fetchFunction = serving('', 503)
    const colours = storeWith(fetchFunction)
    await colours.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
  })

  it('keeps the other lines of a downloaded page with a malformed line, and reports the skipped line', async () => {
    const colours = storeWith(serving(linesPage.replace('"color":"#F5A300"', '"color":"orange"')))
    await colours.start()

    expect(colours.colourOf(tpgOperatorId, '12')).toBeUndefined()
    expect(colours.colourOf(tpgOperatorId, '14')).toBe('#5A1E82')
    expect(problems).toEqual([expect.stringContaining('1 TPG line skipped')])
  })

  it('starts without colours, and says so, when there is no copy and the download fails', async () => {
    const colours = storeWith(serving('', 503))
    await colours.start()

    expect(colours.colourOf(tpgOperatorId, '12')).toBeUndefined()
    expect(problems).toEqual([expect.stringContaining('HTTP 503')])
  })
})

describe('line colours refresh (FR-011a: refreshed at least weekly, the last good copy kept)', () => {
  it.each([
    ['fails', serving('', 500), 'HTTP 500'],
    ['brings a page without the table', serving('<html>Maintenance</html>'), 'no line table'],
  ])('keeps the last good copy when a refresh %s, and reports it', async (_case, fetchFunction, problem) => {
    await cache(linesPage, start)
    const colours = storeWith(fetchFunction)
    await colours.start()

    expect(await colours.refresh()).toBe(false)
    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
    expect(problems).toEqual([expect.stringContaining(problem)])
    expect(await readFile(join(dataDirectory, cachedPageName), 'utf8')).toBe(linesPage)
  })

  it('refreshes 7 days after the last download', async () => {
    await cache(linesPage, start - 2 * day)
    const fetchFunction = serving(repaintedPage)
    const colours = storeWith(fetchFunction)
    await colours.start()

    await vi.advanceTimersByTimeAsync(5 * day - 1)
    expect(fetchFunction).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await vi.waitFor(() => {
      expect(colours.colourOf(tpgOperatorId, '12')).toBe('#123456')
    })
    expect(fetchFunction).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(lineColoursRefreshMilliseconds)
    expect(fetchFunction).toHaveBeenCalledTimes(2)
  })

  it('tries again some hours after a failed refresh', async () => {
    const fetchFunction = serving('', 503)
    const colours = storeWith(fetchFunction)
    await colours.start()
    expect(fetchFunction).toHaveBeenCalledTimes(1)

    fetchFunction.mockImplementation(() => Promise.resolve(new Response(linesPage)))
    await vi.advanceTimersByTimeAsync(lineColoursRetryMilliseconds)
    await vi.waitFor(() => {
      expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
    })
    expect(fetchFunction).toHaveBeenCalledTimes(2)
    expect(lineColoursRetryMilliseconds).toBeLessThan(lineColoursRefreshMilliseconds)
  })

  it('shares one download between concurrent refreshes', async () => {
    await cache(linesPage, start)
    const fetchFunction = serving(linesPage)
    const colours = storeWith(fetchFunction)
    await colours.start()

    await Promise.all([colours.refresh(), colours.refresh()])
    expect(fetchFunction).toHaveBeenCalledTimes(1)
  })

  it('aborts a running download when stopped, and never refreshes after', async () => {
    const fetchFunction = vi.fn<FetchFunction>(abortable())
    const colours = storeWith(fetchFunction)
    const starting = colours.start()
    await vi.waitFor(() => {
      expect(fetchFunction).toHaveBeenCalledTimes(1)
    })
    await colours.stop()
    await starting

    expect(await colours.refresh()).toBe(false)
    expect(colours.colourOf(tpgOperatorId, '12')).toBeUndefined()
    expect(problems).toEqual([])
  })
})

describe('colourOf (FR-011a: TPG lines by operator and public code)', () => {
  it.each([
    [tpgOperatorId, '12', '#F5A300'],
    [tpgOperatorId, 'G+', '#000000'],
    [tpgOperatorId, '999', undefined],
    ['ojp:11', '12', undefined],
    ['ojp:87_TAC', '4', undefined],
    [undefined, '12', undefined],
  ])('gives operator %s line %s the colour %s', async (operatorId, lineCode, colour) => {
    await cache(linesPage, start)
    const colours = storeWith(serving(linesPage))
    await colours.start()

    expect(colours.colourOf(operatorId, lineCode)).toBe(colour)
  })
})

describe('the delivered colour copy (004 FR-005a, data-model "The delivered TPG colour copy")', () => {
  it('answers the copy while a fresh data folder has no table and the download is refused', async () => {
    const colours = storeWith(serving('', 403), deliveredCopy)
    await colours.start()

    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#ABCDEF')
    expect(colours.colourOf(tpgOperatorId, 'D')).toBe('#0A0B0C')
    expect(colours.colourOf(tpgOperatorId, '14')).toBeUndefined()
    expect(colours.colourOf('ojp:11', '12')).toBeUndefined()
  })

  it('answers the copy before the first download has ended', () => {
    const colours = storeWith(abortable(), deliveredCopy)
    void colours.start()

    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#ABCDEF')
  })

  it('lets a table cached in the data folder win over the copy, however old, line by line', async () => {
    await cache(linesPage, start - 400 * day)
    const colours = storeWith(serving('', 403), deliveredCopy)
    await colours.start()

    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
    expect(colours.colourOf(tpgOperatorId, 'D')).toBeUndefined()
  })

  it('replaces the copy for good once a download succeeds, even when a later refresh fails', async () => {
    const fetchFunction = serving(linesPage)
    const colours = storeWith(fetchFunction, deliveredCopy)
    await colours.start()

    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
    expect(colours.colourOf(tpgOperatorId, 'D')).toBeUndefined()

    fetchFunction.mockImplementation(() => Promise.resolve(new Response('', { status: 503 })))
    expect(await colours.refresh()).toBe(false)
    expect(colours.colourOf(tpgOperatorId, '12')).toBe('#F5A300')
    expect(colours.colourOf(tpgOperatorId, 'D')).toBeUndefined()
  })

  it('never writes the copy to the data folder', async () => {
    const colours = storeWith(serving('', 403), deliveredCopy)
    await colours.start()

    expect(await readdir(dataDirectory)).toEqual([])
  })
})
