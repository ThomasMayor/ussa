import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PositionFix, PositionSource } from '../../src/position/position-source.ts'
import { north, type PositionSourceHarness, positionSourceHarness } from '../support/position-source.ts'

let geolocation: PositionSourceHarness['geolocation']
let queries: PositionSourceHarness['queries']
let startedSource: PositionSourceHarness['startedSource']

beforeEach(() => {
  ;({ geolocation, queries, startedSource } = positionSourceHarness())
})

afterEach(() => {
  vi.useRealTimers()
})

describe("position source, the wait of a return (006 data-model Position source, 'Return wait')", () => {
  function settledOf(source: Pick<PositionSource, 'returned'>) {
    const state = { isSettled: false }
    void source.returned()?.then(() => {
      state.isSettled = true
    })

    return state
  }

  async function elapse(milliseconds: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(milliseconds)
  }

  function pausedSource() {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    source.pause()

    return source
  }

  it('waits for nothing at an open, nor while the position is followed', () => {
    const source = startedSource()
    expect(source.returned()).toBeUndefined()

    geolocation.cachedFix(north(0))
    expect(source.returned()).toBeUndefined()
  })

  it('waits while paused, then until the first new position', async () => {
    const source = pausedSource()
    const wait = settledOf(source)
    await elapse(60_000)
    expect(wait.isSettled).toBe(false)

    source.resume()
    await elapse(1500)
    expect(wait.isSettled).toBe(false)

    geolocation.watchFix(north(5))
    await elapse(0)
    expect(wait.isSettled).toBe(true)
  })

  it('is not ended by a position from before the return', async () => {
    const source = pausedSource()
    const whileAway = Date.now() + 5000
    await elapse(60_000)
    const wait = settledOf(source)
    source.resume()
    geolocation.cachedFix(north(5), whileAway)
    await elapse(1999)
    expect(wait.isSettled).toBe(false)

    await elapse(1)
    expect(wait.isSettled).toBe(true)
  })

  it('waits 2 seconds at most after the resume', async () => {
    const source = pausedSource()
    const wait = settledOf(source)
    source.resume()
    await elapse(1999)
    expect(wait.isSettled).toBe(false)

    await elapse(1)
    expect(wait.isSettled).toBe(true)
  })

  it('starts again at each pause', async () => {
    const source = pausedSource()
    const wait = settledOf(source)
    source.resume()
    await elapse(1500)
    source.pause()
    await elapse(5000)
    expect(wait.isSettled).toBe(false)

    source.resume()
    await elapse(2000)
    expect(wait.isSettled).toBe(true)
  })

  it.each([
    [
      'refused',
      () => {
        geolocation.watchError(1)
      },
    ],
    [
      'stopped',
      (source: { stop: () => void }) => {
        source.stop()
      },
    ],
  ])('ends when the source is %s', async (_case, end) => {
    const source = pausedSource()
    const wait = settledOf(source)
    source.resume()
    end(source)
    await elapse(0)

    expect(wait.isSettled).toBe(true)
  })

  it('asks at the last known point when no newer position comes, once, though its minute is not over (D79)', async () => {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    geolocation.watchFix(north(0))
    vi.advanceTimersByTime(5000)
    geolocation.watchFix(north(200))
    const movedAt = Date.now()
    source.pause()
    let queriedAtTheEnd: PositionFix | undefined
    void source.returned()?.then(() => {
      queriedAtTheEnd = queries.at(-1)
    })
    source.resume()
    geolocation.cachedFix(north(200), movedAt)
    geolocation.watchFix(north(200), movedAt)
    await elapse(1999)
    expect(queries).toEqual([north(0)])

    await elapse(1)
    expect(queriedAtTheEnd).toEqual(north(200))

    await elapse(120_000)
    expect(queries).toEqual([north(0), north(200)])
  })

  it('asks for nothing at the end of the wait without a known move', async () => {
    const source = pausedSource()
    const wait = settledOf(source)
    source.resume()
    await elapse(2000)

    expect(wait.isSettled).toBe(true)
    expect(queries).toEqual([north(0)])
  })

  it('has already queried the new position when the wait ends', async () => {
    const source = pausedSource()
    let queriedAtTheEnd: PositionFix | undefined
    void source.returned()?.then(() => {
      queriedAtTheEnd = queries.at(-1)
    })
    source.resume()
    vi.advanceTimersByTime(100)
    geolocation.watchFix(north(200))
    await elapse(0)

    expect(queriedAtTheEnd).toEqual(north(200))
  })
})
