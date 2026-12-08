import { chmod, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { type Stop, TransportMode } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { atlasPermalink, downloadAtlas } from '../src/stop-index/atlas-download.ts'
import {
  isWritableDirectory,
  nextDailyRefreshAt,
  normaliseStopName,
  type StopIndexStore,
} from '../src/stop-index/stop-index.ts'
import {
  annemasse,
  atlasWithoutRows,
  cachedCsvName,
  type FetchFunction,
  sample,
  sampleLines,
  sampleStopCount,
  serving,
  stopIndexHarness,
  withoutByteOrderMark,
} from './support/stop-index-store.ts'

const belAirTwin: Stop = { ...annemasse, id: 'ch:1:sloid:87387', name: 'Duplicate of Bel-Air' }
const harness = stopIndexHarness()

function abortable(): FetchFunction {
  return (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'))
      })
    })
}

describe('stop index loading (FR-007, research R6)', () => {
  it('loads the cached atlas copy from DATA_DIR, without downloading', async () => {
    await writeFile(join(harness.dataDirectory, cachedCsvName), sample)
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    expect(fetchFunction).not.toHaveBeenCalled()
    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
  })

  it('downloads atlas through the permalink, following its redirect, when there is no cached copy', async () => {
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe(atlasPermalink)
    expect(init?.redirect).toBe('manual')
    expect(await readFile(join(harness.dataDirectory, cachedCsvName), 'utf8')).toBe(withoutByteOrderMark(sample))
    expect(index.current()?.sourceLastModified).toBe(Date.parse('2026-11-18T22:05:11Z'))
  })

  it('downloads a fresh copy when the cached one is unusable', async () => {
    await writeFile(join(harness.dataDirectory, cachedCsvName), 'not an atlas file')
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
  })

  it('merges the French railway stations, without doubling a stop atlas already has', async () => {
    const index = harness.storeWith(serving(sample), [annemasse, belAirTwin])
    await index.start()

    const stops = index.current()?.stops ?? []
    expect(stops).toContainEqual({ ...annemasse, modes: [TransportMode.Train, TransportMode.Unknown] })
    expect(stops.filter((stop) => stop.id === 'ch:1:sloid:87387')).toHaveLength(1)
    expect(stops.find((stop) => stop.id === 'ch:1:sloid:87387')?.name).toBe('Genève, Bel-Air')
  })

  it('adds Unknown to the modes of a French station, so hiding trains never leaves it out with its buses (owner decision, review cycle 13)', async () => {
    const index = harness.storeWith(serving(sample), [annemasse])
    await index.start()

    expect(index.current()?.stops.find((stop) => stop.id === annemasse.id)?.modes).toEqual([
      TransportMode.Train,
      TransportMode.Unknown,
    ])
  })

  it('holds a normalised name per stop for the search, accents, case and punctuation folded', async () => {
    const index = harness.storeWith(serving(sample))
    await index.start()

    const current = index.current()
    const belAir = current?.stops.findIndex((stop) => stop.id === 'ch:1:sloid:87387') ?? -1
    expect(current?.normalisedNames[belAir]).toBe('geneve bel air')
    expect(normaliseStopName("Annemasse, Pont d'Etrembières")).toBe('annemasse pont d etrembieres')
  })

  it('stays without an index when the first download fails, and retries 10 minutes later', async () => {
    vi.useFakeTimers()
    const fetchFunction = vi
      .fn<FetchFunction>()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValue(new Response(sample))
    const index = harness.storeWith(fetchFunction)
    await index.start()
    expect(index.current()).toBeUndefined()

    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await vi.waitFor(() => {
      expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
    })
  })
})

describe('stop index safety (review cycle 4)', () => {
  it('refuses a first copy with fewer stops than the minimum, header-only included', async () => {
    const index = harness.storeWith(serving(sampleLines[0] ?? ''))
    await index.start()

    expect(index.current()).toBeUndefined()
    expect(harness.problems.join()).toContain('below the minimum')
  })

  it('ignores a cached copy below the minimum and downloads a fresh one', async () => {
    await writeFile(join(harness.dataDirectory, cachedCsvName), atlasWithoutRows(40))
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
  })

  it('stops a first-start download at once, and schedules nothing afterwards', async () => {
    vi.useFakeTimers()
    const fetchFunction = vi.fn<FetchFunction>(abortable())
    const index = harness.storeWith(fetchFunction)
    const starting = index.start()
    await vi.waitFor(() => {
      expect(fetchFunction).toHaveBeenCalledTimes(1)
    })

    await index.stop()
    await starting
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000)
    expect(fetchFunction).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('downloads nothing when stopped before the first download starts', async () => {
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    const starting = index.start()

    await index.stop()
    await starting
    expect(fetchFunction).not.toHaveBeenCalled()
  })

  it('stops while waiting to retry, and schedules nothing afterwards', async () => {
    vi.useFakeTimers()
    const fetchFunction = serving(sample, 503)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    await index.stop()
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(fetchFunction).toHaveBeenCalledTimes(1)
  })

  it('keeps a valid download in memory when DATA_DIR cannot be written, and reports it', async () => {
    await chmod(harness.dataDirectory, 0o500)
    const index = harness.storeWith(serving(sample))
    await index.start()

    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
    expect(harness.problems.join()).toContain('atlas cache not written')
    expect(await readdir(harness.dataDirectory)).toEqual([])
  })

  it('tells whether DATA_DIR can be written', async () => {
    expect(await isWritableDirectory(join(harness.dataDirectory, 'nested'))).toBe(true)
    await chmod(harness.dataDirectory, 0o500)
    expect(await isWritableDirectory(harness.dataDirectory)).toBe(false)
    expect(await isWritableDirectory(join(harness.dataDirectory, 'other'))).toBe(false)
  })

  it('dates a cached index with its download time, and refreshes at start when it is a day old', async () => {
    const downloadedAt = Date.parse('2026-11-18T04:00:00+01:00')
    await writeFile(join(harness.dataDirectory, cachedCsvName), sample)
    await writeFile(join(harness.dataDirectory, 'atlas-service-points.meta.json'), JSON.stringify({ downloadedAt }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-19T10:00:00+01:00'))
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(index.current()?.loadedAt).toBeGreaterThanOrEqual(Date.parse('2026-11-19T10:00:00+01:00'))
    })
  })

  it('keeps the download time of a recent cached copy', async () => {
    const downloadedAt = Date.parse('2026-11-19T04:00:00+01:00')
    await writeFile(join(harness.dataDirectory, cachedCsvName), sample)
    await writeFile(join(harness.dataDirectory, 'atlas-service-points.meta.json'), JSON.stringify({ downloadedAt }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-19T10:00:00+01:00'))
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    expect(fetchFunction).not.toHaveBeenCalled()
    expect(index.current()?.loadedAt).toBe(downloadedAt)
  })

  it('shares one download between concurrent refreshes', async () => {
    await writeFile(join(harness.dataDirectory, cachedCsvName), sample)
    const fetchFunction = serving(sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()

    await Promise.all([index.refresh(), index.refresh()])
    expect(fetchFunction).toHaveBeenCalledTimes(1)
  })

  it('refuses an atlas file larger than the size limit', async () => {
    const declaredTooLarge = vi.fn<FetchFunction>(() =>
      Promise.resolve(new Response(sample, { headers: { 'content-length': '2000' } })),
    )
    await expect(downloadAtlas(declaredTooLarge, { maximumBytes: 1000 })).rejects.toThrow('larger than')
    await expect(downloadAtlas(serving(sample), { maximumBytes: 1000 })).rejects.toThrow('larger than')
  })
})

describe('stop index refresh (FR-008)', () => {
  async function startedWithSample(fetchFunction: FetchFunction): Promise<StopIndexStore> {
    await writeFile(join(harness.dataDirectory, cachedCsvName), sample)
    const index = harness.storeWith(fetchFunction)
    await index.start()
    return index
  }

  it('swaps in a valid new copy, and replaces the cached file without leaving a temporary file', async () => {
    const smaller = atlasWithoutRows(5)
    const index = await startedWithSample(serving(smaller))
    const before = index.current()

    expect(await index.refresh()).toBe(true)
    expect(index.current()).not.toBe(before)
    expect(index.current()?.stops.length).toBeLessThan(sampleStopCount + 1)
    expect(await readFile(join(harness.dataDirectory, cachedCsvName), 'utf8')).toBe(withoutByteOrderMark(smaller))
    expect((await readdir(harness.dataDirectory)).sort()).toEqual([cachedCsvName, 'atlas-service-points.meta.json'])
  })

  it.each([
    ['a download error', serving(sample, 500)],
    ['a file without the required columns', serving('sloid;status\nch:1:sloid:1;VALIDATED\n')],
    ['a stop count that dropped by more than 20 %', serving(atlasWithoutRows(15))],
  ])('keeps the previous index and reports the failure on %s', async (_case, fetchFunction) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-20T04:00:00+01:00'))
    const index = await startedWithSample(fetchFunction)
    const before = index.current()

    expect(await index.refresh()).toBe(false)
    expect(index.current()?.stops).toEqual(before?.stops)
    expect(index.current()?.lastRefreshFailedAt).toBe(Date.parse('2026-11-20T04:00:00+01:00'))
    expect(await readFile(join(harness.dataDirectory, cachedCsvName), 'utf8')).toBe(sample)
  })

  it('clears the failure once a refresh succeeds', async () => {
    const fetchFunction = vi
      .fn<FetchFunction>()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValue(new Response(sample))
    const index = await startedWithSample(fetchFunction)

    await index.refresh()
    expect(index.current()?.lastRefreshFailedAt).toBeDefined()
    await index.refresh()
    expect(index.current()).not.toHaveProperty('lastRefreshFailedAt')
  })

  it('refreshes every day at 04:00 Europe/Zurich', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-19T10:00:00+01:00'))
    const fetchFunction = serving(sample)
    const index = await startedWithSample(fetchFunction)
    const refreshAt = Date.parse('2026-11-20T04:00:00+01:00')

    await vi.advanceTimersByTimeAsync(refreshAt - Date.now() - 1)
    expect(fetchFunction).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchFunction).toHaveBeenCalledTimes(1)
    await vi.waitFor(async () => {
      expect(index.current()?.loadedAt).toBe(refreshAt)
      const meta = await readFile(join(harness.dataDirectory, 'atlas-service-points.meta.json'), 'utf8')
      expect(meta).toContain(String(refreshAt))
    })
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000)
    expect(fetchFunction).toHaveBeenCalledTimes(2)
  })
})

describe('nextDailyRefreshAt', () => {
  it.each([
    ['2026-11-19T10:00:00+01:00', '2026-11-20T04:00:00+01:00'],
    ['2026-11-19T03:59:59+01:00', '2026-11-19T04:00:00+01:00'],
    ['2026-11-19T04:00:00+01:00', '2026-11-20T04:00:00+01:00'],
    ['2027-03-27T10:00:00+01:00', '2027-03-28T04:00:00+02:00'],
    ['2026-10-24T23:30:00+02:00', '2026-10-25T04:00:00+01:00'],
    ['2026-12-31T23:59:00+01:00', '2027-01-01T04:00:00+01:00'],
  ])('after %s is %s', (now, expected) => {
    expect(nextDailyRefreshAt(Date.parse(now))).toBe(Date.parse(expected))
  })
})
