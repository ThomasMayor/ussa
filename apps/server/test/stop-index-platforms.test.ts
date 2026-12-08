import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MapPlatform } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import type { PlatformsByStopId, PlatformsSource } from '../src/stop-index/stop-index.ts'
import {
  annemasse,
  atlasWithoutRows,
  cachedCsvName,
  type FetchFunction,
  sample,
  sampleStopCount,
  serving,
  stopIndexHarness,
} from './support/stop-index-store.ts'

const harness = stopIndexHarness()

describe('the platforms of the stop index (research R7, data-model TrafficPoint)', () => {
  const belAirId = 'ch:1:sloid:87387'
  const platformA: MapPlatform = { designation: 'A', latitude: 46.20486923237, longitude: 6.14346458213 }
  const platformB: MapPlatform = { designation: 'B', latitude: 46.20453141233, longitude: 6.14344853547 }

  function platformsOf(...platforms: MapPlatform[]): PlatformsByStopId {
    return new Map([[belAirId, platforms]])
  }

  function sourceOf(loaded: PlatformsByStopId | undefined, ...refreshed: (PlatformsByStopId | undefined)[]) {
    const refresh = vi.fn<PlatformsSource['refresh']>(() => Promise.resolve(refreshed.shift()))

    return { load: vi.fn<PlatformsSource['load']>(() => Promise.resolve(loaded)), refresh }
  }

  async function startedWith(source: PlatformsSource | undefined, fetchFunction = serving(sample)) {
    await writeFile(join(harness.dataDirectory, cachedCsvName), sample)
    const index = harness.storeWith(fetchFunction, [annemasse], source)
    await index.start()

    return index
  }

  it('starts without platforms when it has no source of them', async () => {
    const index = await startedWith(undefined)

    expect(index.current()?.platformsByStopId.size).toBe(0)
  })

  it('starts with the platforms of the copy in DATA_DIR, without downloading them again', async () => {
    const source = sourceOf(platformsOf(platformA, platformB))
    const index = await startedWith(source)

    expect(index.current()?.platformsByStopId.get(belAirId)).toEqual([platformA, platformB])
    expect(source.refresh).not.toHaveBeenCalled()
  })

  it('starts without platforms when the file is missing, asks for it at once and gains them when it comes', async () => {
    const source = sourceOf(undefined, platformsOf(platformA))
    const index = await startedWith(source)

    expect(source.refresh).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(index.current()?.platformsByStopId.get(belAirId)).toEqual([platformA])
    })
    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
  })

  it('stays without platforms, the stops unharmed, when the file cannot be had', async () => {
    const source = sourceOf(undefined, undefined)
    const index = await startedWith(source)

    await vi.waitFor(() => {
      expect(source.refresh).toHaveBeenCalledTimes(1)
    })
    expect(index.current()?.platformsByStopId.size).toBe(0)
    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
    expect(index.current()).not.toHaveProperty('lastRefreshFailedAt')
  })

  it('refreshes the platforms with the stop list every day, and keeps the last good ones when a refresh fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-19T10:00:00+01:00'))
    const source = sourceOf(platformsOf(platformA), platformsOf(platformA, platformB), undefined)
    const index = await startedWith(source)
    const day = 24 * 60 * 60_000

    await vi.advanceTimersByTimeAsync(Date.parse('2026-11-20T04:00:00+01:00') - Date.now())
    await vi.waitFor(() => {
      expect(index.current()?.platformsByStopId.get(belAirId)).toEqual([platformA, platformB])
    })
    await vi.advanceTimersByTimeAsync(day)
    await vi.waitFor(() => {
      expect(source.refresh).toHaveBeenCalledTimes(2)
    })
    expect(index.current()?.platformsByStopId.get(belAirId)).toEqual([platformA, platformB])
  })

  it('downloads the platforms no more than daily while the stop list is missing, though the stop list is asked every 10 minutes (review D)', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-19T10:00:00+01:00'))
    const atlas = vi
      .fn<FetchFunction>()
      .mockImplementation(() => Promise.resolve(new Response('unavailable', { status: 503 })))
    const withCopy = sourceOf(platformsOf(platformA))
    const index = harness.storeWith(atlas, [annemasse], withCopy)
    await index.start()

    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(index.current()).toBeUndefined()
    expect(atlas).toHaveBeenCalledTimes(7)
    expect(withCopy.refresh).not.toHaveBeenCalled()
    await index.stop()

    const withoutCopy = sourceOf(undefined)
    const later = harness.storeWith(atlas, [annemasse], withoutCopy)
    await later.start()
    await vi.advanceTimersByTimeAsync(60 * 60_000)

    expect(withoutCopy.refresh).toHaveBeenCalledTimes(1)
  })

  it('refreshes the platforms at the first 04:00 after the stop list comes back', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-19T10:00:00+01:00'))
    const atlas = vi
      .fn<FetchFunction>()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockImplementation(() => Promise.resolve(new Response(sample)))
    const source = sourceOf(platformsOf(platformA), platformsOf(platformA, platformB))
    const index = harness.storeWith(atlas, [annemasse], source)
    await index.start()

    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await vi.waitFor(() => {
      expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
      expect(vi.getTimerCount()).toBe(1)
    })
    expect(source.refresh).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(Date.parse('2026-11-20T04:00:00+01:00') - Date.now())
    await vi.waitFor(() => {
      expect(index.current()?.platformsByStopId.get(belAirId)).toEqual([platformA, platformB])
    })
    expect(source.refresh).toHaveBeenCalledTimes(1)
  })

  it('starts all the same, and says so, when the platforms source throws', async () => {
    const source: PlatformsSource = {
      load: () => Promise.reject(new Error('copy unreadable')),
      refresh: () => Promise.reject(new Error('download broken')),
    }
    const index = await startedWith(source)

    await vi.waitFor(() => {
      expect(harness.problems).toEqual([
        'cached platforms copy ignored: copy unreadable',
        'platforms refresh failed: download broken',
      ])
    })
    expect(index.current()?.stops).toHaveLength(sampleStopCount + 1)
    expect(index.current()?.platformsByStopId.size).toBe(0)
  })

  it('keeps the platforms when the stop list is swapped for a new copy', async () => {
    const index = await startedWith(sourceOf(platformsOf(platformA)), serving(atlasWithoutRows(5)))

    expect(await index.refresh()).toBe(true)
    expect(index.current()?.stops.length).toBeLessThan(sampleStopCount + 1)
    expect(index.current()?.platformsByStopId.get(belAirId)).toEqual([platformA])
  })

  it('stops a platforms download when the store stops, and takes nothing afterwards', async () => {
    let aborted = false
    const source: PlatformsSource = {
      load: () => Promise.resolve(undefined),
      refresh: (signal) =>
        new Promise((resolve) => {
          signal?.addEventListener('abort', () => {
            aborted = true
            resolve(platformsOf(platformA))
          })
        }),
    }
    const index = await startedWith(source)

    await index.stop()

    expect(aborted).toBe(true)
    expect(index.current()?.platformsByStopId.size).toBe(0)
  })
})
