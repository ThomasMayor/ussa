import type { MapBox, MapStop } from '@nearby-departures/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createMapStopsQuery,
  MapStopsKind,
  mapStopsSettleMilliseconds,
  type MapStopsState,
} from '../../src/map/map-stops-query.ts'
import { belAir, mapStopOf } from '../support/map.ts'

const box: MapBox = { south: 46.2, west: 6.135, north: 46.21, east: 6.15 }
const otherBox: MapBox = { south: 46.21, west: 6.135, north: 46.22, east: 6.15 }
const stops = [mapStopOf('bel-air', belAir)]
const otherStops = [mapStopOf('cornavin', { latitude: 46.2102, longitude: 6.1424 })]

interface Asked {
  box: MapBox
  signal: AbortSignal
  answer: (stops: MapStop[] | undefined) => void
}

function started(cache = new Map<string, readonly MapStop[]>()) {
  const asked: Asked[] = []
  const states: MapStopsState[] = []
  const query = createMapStopsQuery({
    cache,
    fetchStops: (askedBox, signal) =>
      new Promise((resolve) => {
        asked.push({ box: askedBox, signal, answer: resolve })
      }),
    onState: (state) => states.push(state),
  })

  return { asked, states, query }
}

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(mapStopsSettleMilliseconds)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the stops of the visible area (T059, FR-005, FR-009, research R7)', () => {
  it('asks once the view has stayed still for 300 ms, with the box alone', async () => {
    const { asked, states, query } = started()

    query.viewSettled(box)
    await vi.advanceTimersByTimeAsync(mapStopsSettleMilliseconds - 1)
    expect(asked).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(1)
    expect(asked.map((each) => each.box)).toEqual([box])
    expect(states).toEqual([{ kind: MapStopsKind.Loading, stops: [] }])
  })

  it('gives the stops when the answer comes', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()

    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Loaded, stops })
  })

  it('asks once for a view that settles again before the 300 ms have passed', async () => {
    const { asked, query } = started()

    query.viewSettled(box)
    await vi.advanceTimersByTimeAsync(200)
    query.viewSettled(otherBox)
    await vi.advanceTimersByTimeAsync(200)
    expect(asked).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(100)
    expect(asked.map((each) => each.box)).toEqual([otherBox])
  })

  it('drops the request once the view has settled on another area, and never shows its answer', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()

    query.viewMoved(true)
    query.viewSettled(otherBox)
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    expect(asked[0]?.signal.aborted).toBe(true)
    expect(states.some((state) => state.kind === MapStopsKind.Loaded)).toBe(false)
  })

  it('cancels the wait when the rider moves the map before the 300 ms have passed', async () => {
    const { asked, query } = started()

    query.viewSettled(box)
    query.viewMoved(true)
    await settle()

    expect(asked).toHaveLength(0)
  })

  it('keeps the answers in memory by box: a box already answered is drawn again with no request', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)
    query.viewSettled(otherBox)
    await settle()
    asked[1]?.answer(otherStops)
    await vi.advanceTimersByTimeAsync(0)

    query.viewSettled(box)
    await settle()

    expect(asked).toHaveLength(2)
    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Loaded, stops })
  })

  it('shares that memory with the next map of the session', async () => {
    const cache = new Map<string, readonly MapStop[]>()
    const first = started(cache)
    first.query.viewSettled(box)
    await settle()
    first.asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)
    first.query.stop()

    const second = started(cache)
    second.query.viewSettled(box)
    await settle()

    expect(second.asked).toHaveLength(0)
    expect(second.states.at(-1)).toEqual({ kind: MapStopsKind.Loaded, stops })
  })

  it('keeps the stops already drawn while the stops of a new area load', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    query.viewSettled(otherBox)
    await settle()

    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Loading, stops })
  })

  it('says that the stops failed, keeps no failed answer, and asks again at the next view or when told to retry', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Failed, stops: [] })

    query.retry()
    expect(asked.map((each) => each.box)).toEqual([box, box])
    asked[1]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)
    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Loaded, stops })

    query.retry()
    expect(asked).toHaveLength(2)
  })

  it('keeps the stops already drawn when the stops of a new area fail', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    query.viewSettled(otherBox)
    await settle()
    asked[1]?.answer(undefined)
    await vi.advanceTimersByTimeAsync(0)

    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Failed, stops })
  })

  it('draws no stop below street level, and asks for nothing', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    query.viewSettled(undefined)
    await settle()

    expect(asked).toHaveLength(1)
    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Idle, stops: [] })
  })

  it('asks for nothing more once stopped, and drops the request in flight', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    query.viewSettled(otherBox)

    query.stop()
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    expect(asked).toHaveLength(1)
    expect(asked[0]?.signal.aborted).toBe(true)
    expect(states).toEqual([{ kind: MapStopsKind.Loading, stops: [] }])
  })
})

describe('the stops while the map follows the rider (006 T069, FR-032, research R13)', () => {
  it('keeps the request of an area through a move that ends in the same area, the rider’s own included', async () => {
    for (const byHand of [false, true]) {
      const { asked, states, query } = started()
      query.viewSettled(box)
      await settle()

      query.viewMoved(byHand)
      query.viewSettled({ ...box })
      await settle()
      expect(asked).toHaveLength(1)
      expect(asked[0]?.signal.aborted).toBe(false)

      asked[0]?.answer(stops)
      await vi.advanceTimersByTimeAsync(0)
      expect(states.at(-1)).toEqual({ kind: MapStopsKind.Loaded, stops })
    }
  })

  it('asks 300 ms after the first stop in an area although the map never stays still that long', async () => {
    const { asked, query } = started()

    for (let move = 0; move < 10; move += 1) {
      query.viewMoved(false)
      query.viewSettled(box)
      await vi.advanceTimersByTimeAsync(200)
    }

    expect(asked.map((each) => each.box)).toEqual([box])
  })

  it('asks for the new area, once, when the map follows the rider into it', async () => {
    const { asked, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    for (let move = 0; move < 10; move += 1) {
      query.viewMoved(false)
      query.viewSettled(otherBox)
      await vi.advanceTimersByTimeAsync(1000)
    }

    expect(asked.map((each) => each.box)).toEqual([box, otherBox])
  })

  it('says nothing again for an area already shown', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)
    const said = states.length

    query.viewMoved(false)
    query.viewSettled(box)
    await settle()

    expect(states).toHaveLength(said)
  })

  it('never asks again by itself for an area that failed, but does after a move of the rider', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(undefined)
    await vi.advanceTimersByTimeAsync(0)

    for (let move = 0; move < 30; move += 1) {
      query.viewMoved(false)
      query.viewSettled(box)
      await vi.advanceTimersByTimeAsync(1000)
    }

    expect(asked).toHaveLength(1)
    expect(states.at(-1)?.kind).toBe(MapStopsKind.Failed)

    query.viewMoved(true)
    query.viewSettled(box)
    await settle()
    expect(asked).toHaveLength(2)
  })

  it('still retries an area that failed after the map followed the rider inside it', async () => {
    const { asked, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(undefined)
    await vi.advanceTimersByTimeAsync(0)
    query.viewMoved(false)
    query.viewSettled(box)
    await settle()

    query.retry()

    expect(asked.map((each) => each.box)).toEqual([box, box])
  })

  it('goes back to the area shown when the map leaves it and returns before the 300 ms', async () => {
    const { asked, states, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(stops)
    await vi.advanceTimersByTimeAsync(0)

    query.viewSettled(otherBox)
    await vi.advanceTimersByTimeAsync(100)
    query.viewSettled(box)
    await settle()

    expect(asked).toHaveLength(1)
    expect(states.at(-1)).toEqual({ kind: MapStopsKind.Loaded, stops })
  })

  it('does not retry the failed area it has just left', async () => {
    const { asked, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(undefined)
    await vi.advanceTimersByTimeAsync(0)

    query.viewSettled(otherBox)
    query.retry()
    await settle()

    expect(asked.map((each) => each.box)).toEqual([box, otherBox])
  })

  it('keeps a retry that left while the rider moves the map inside the same area', async () => {
    const { asked, query } = started()
    query.viewSettled(box)
    await settle()
    asked[0]?.answer(undefined)
    await vi.advanceTimersByTimeAsync(0)

    query.viewMoved(true)
    query.retry()
    query.viewSettled(box)
    await settle()

    expect(asked).toHaveLength(2)
    expect(asked[1]?.signal.aborted).toBe(false)
  })
})
