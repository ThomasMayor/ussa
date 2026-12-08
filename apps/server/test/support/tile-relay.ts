import { gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, beforeEach, vi } from 'vitest'
import type { TileCache, TileId } from '../../src/map/tile-cache.ts'
import {
  createTileRelay,
  type TileAnswer,
  TileAnswerKind,
  type TileRelay,
  type TileRelayOptions,
} from '../../src/map/tile-relay.ts'
import { type RecordingTotals, recordingTotals } from './totals.ts'

export type FetchFunction = typeof fetch

export interface MemoryCache extends TileCache {
  copies: Map<string, { body: Buffer; fetchedAt: number }>
  refusesWrites: boolean
  put(tile: TileId, body: Buffer, fetchedAt: number): void
}

export interface TileRelayHarness {
  readonly cache: MemoryCache
  readonly totals: RecordingTotals
  readonly problems: string[]
  relayWith(fetchFunction: FetchFunction, withContact?: boolean): TileRelay
  relayOf(options: TileRelayOptions): TileRelay
}

export const second = 1000
export const minute = 60 * second
export const day = 24 * 60 * minute
export const contact = 'carte@example.ch'
export const belAir: TileId = { zoom: 14, x: 8471, y: 5815 }
export const northOfBelAir: TileId = { zoom: 14, x: 8471, y: 5814 }
export const tileBody = Buffer.from([0x1a, 0x03, 0x01, 0x02, 0x03, 0x1a, 0x01, 0x09])
export const newerBody = Buffer.from([0x1a, 0x02, 0x07, 0x08])

export function keyOf({ zoom, x, y }: TileId): string {
  return `${String(zoom)}-${String(x)}-${String(y)}`
}

export function memoryCache(): MemoryCache {
  const copies = new Map<string, { body: Buffer; fetchedAt: number }>()
  const cache: MemoryCache = {
    copies,
    refusesWrites: false,
    put(tile, body, fetchedAt) {
      copies.set(keyOf(tile), { body: gzipSync(body), fetchedAt })
    },
    read: (tile) => Promise.resolve(copies.get(keyOf(tile))),
    store(tile, decodedBody) {
      const body = gzipSync(decodedBody)

      if (!cache.refusesWrites) {
        copies.set(keyOf(tile), { body, fetchedAt: Date.now() })
      }

      return Promise.resolve({ body, kept: !cache.refusesWrites })
    },
    swept: () => Promise.resolve(),
  }

  return cache
}

export function answering(body: Uint8Array | string, init: ResponseInit = {}) {
  return vi.fn<FetchFunction>(() => Promise.resolve(new Response(body, init)))
}

export function hanging() {
  return vi.fn<FetchFunction>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted', 'AbortError'))
        })
      }),
  )
}

export function decoded(answer: TileAnswer): Buffer | undefined {
  return answer.kind === TileAnswerKind.Tile ? gunzipSync(answer.body) : undefined
}

export function tileRelayHarness(): TileRelayHarness {
  let cache = memoryCache()
  let problems: string[] = []
  let totals = recordingTotals()
  const relays: TileRelay[] = []

  function relayOf(options: TileRelayOptions): TileRelay {
    const relay = createTileRelay(options)
    relays.push(relay)

    return relay
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T08:00:00+01:00'))
    cache = memoryCache()
    problems = []
    totals = recordingTotals()
  })

  afterEach(async () => {
    if (vi.isFakeTimers()) {
      await vi.runAllTimersAsync()
    }

    await Promise.all(relays.splice(0).map((relay) => relay.settled()))
    vi.useRealTimers()
  })

  return {
    get cache() {
      return cache
    },
    get problems() {
      return problems
    },
    get totals() {
      return totals
    },
    relayWith(fetchFunction, withContact = true) {
      return relayOf({
        cache,
        fetch: fetchFunction,
        contact: withContact ? contact : undefined,
        onProblem: (problem) => problems.push(problem),
        totals,
      })
    },
    relayOf,
  }
}
