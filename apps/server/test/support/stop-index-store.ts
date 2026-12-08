import { chmod, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Stop, TransportMode } from '@nearby-departures/core'
import { afterEach, beforeEach, vi } from 'vitest'
import { createStopIndexStore, type PlatformsSource, type StopIndexStore } from '../../src/stop-index/stop-index.ts'

export type FetchFunction = typeof fetch

export interface StopIndexHarness {
  readonly dataDirectory: string
  readonly problems: string[]
  storeWith(fetchFunction: FetchFunction, frenchStations?: Stop[], platforms?: PlatformsSource): StopIndexStore
}

export const sample = await readFile(join(import.meta.dirname, '..', 'fixtures', 'atlas-sample.csv'), 'utf8')
export const sampleLines = sample.trimEnd().split('\n')
export const sampleStopCount = 47
export const cachedCsvName = 'atlas-service-points.csv'
export const annemasse: Stop = {
  id: '8774549',
  name: 'Annemasse',
  latitude: 46.19934409,
  longitude: 6.23640115,
  modes: [TransportMode.Train],
}

export function withoutByteOrderMark(text: string): string {
  return text.replace(/^\uFEFF/, '')
}

export function atlasWithoutRows(count: number): string {
  return `${sampleLines.slice(0, sampleLines.length - count).join('\n')}\n`
}

export function serving(csv: string, status = 200) {
  return vi.fn<FetchFunction>(() =>
    Promise.resolve(new Response(csv, { status, headers: { 'last-modified': 'Wed, 18 Nov 2026 22:05:11 GMT' } })),
  )
}

export function stopIndexHarness(): StopIndexHarness {
  let dataDirectory = ''
  let problems: string[] = []
  let store: StopIndexStore | undefined

  beforeEach(async () => {
    problems = []
    dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-stop-index-'))
  })

  afterEach(async () => {
    await store?.stop()
    store = undefined
    vi.useRealTimers()
    await chmod(dataDirectory, 0o700)
    await rm(dataDirectory, { recursive: true, force: true })
  })

  return {
    get dataDirectory() {
      return dataDirectory
    },
    get problems() {
      return problems
    },
    storeWith(fetchFunction, frenchStations = [annemasse], platforms) {
      store = createStopIndexStore({
        dataDirectory,
        fetch: fetchFunction,
        frenchStations,
        minimumAtlasStops: 30,
        onProblem: (problem) => problems.push(problem),
        ...(platforms === undefined ? {} : { platforms }),
      })

      return store
    },
  }
}
