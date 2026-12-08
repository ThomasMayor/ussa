import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isPoorAccuracy, PositionProblem } from '../../src/position/position-source.ts'
import { north, type PositionSourceHarness, positionSourceHarness } from '../support/position-source.ts'

let geolocation: PositionSourceHarness['geolocation']
let queries: PositionSourceHarness['queries']
let queryTimes: PositionSourceHarness['queryTimes']
let fixes: PositionSourceHarness['fixes']
let problems: PositionSourceHarness['problems']
let startedSource: PositionSourceHarness['startedSource']

beforeEach(() => {
  ;({ geolocation, queries, queryTimes, fixes, problems, startedSource } = positionSourceHarness())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('position source start (FR-001, research R10)', () => {
  it('asks first for a cached fix up to 10 minutes old, then watches with high accuracy', () => {
    startedSource()
    expect(geolocation.currentOptions).toMatchObject({ maximumAge: 600_000, enableHighAccuracy: false })
    expect(geolocation.watchOptions).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 })
  })

  it('queries the board at the first fix', () => {
    startedSource()
    geolocation.cachedFix(north(0))
    expect(queries).toEqual([north(0)])
  })

  it('queries again at once when the first high-accuracy fix is more than 50 m from the cached one (AS-1.2)', () => {
    startedSource()
    geolocation.cachedFix(north(0, 400))
    vi.advanceTimersByTime(2000)
    geolocation.watchFix(north(80))
    expect(queries).toEqual([north(0, 400), north(80)])
  })

  it('does not query again when the high-accuracy fix is within 50 m of the cached one', () => {
    startedSource()
    geolocation.cachedFix(north(0, 400))
    geolocation.watchFix(north(30))
    expect(queries).toHaveLength(1)
  })

  it('ignores a cached fix that arrives after a newer high-accuracy fix (review cycle 5)', () => {
    startedSource()
    geolocation.watchFix(north(0, 8))
    geolocation.cachedFix(north(400, 900), Date.now() - 10 * 60_000)
    vi.advanceTimersByTime(60_000)
    expect(queries).toEqual([north(0, 8)])
  })

  it('queries at once when the accuracy turns from poor to good after a move of more than 50 m', () => {
    startedSource()
    geolocation.cachedFix(north(0, 400))
    geolocation.watchFix(north(30, 1200))
    vi.advanceTimersByTime(5000)
    geolocation.watchFix(north(300, 8))
    expect(queries).toEqual([north(0, 400), north(300, 8)])
  })

  it('reports every fix, so the board can show a poor accuracy (AS-1.4)', () => {
    startedSource()
    geolocation.cachedFix(north(0, 400))
    geolocation.watchFix(north(30, 8))
    expect(fixes.map((fix) => fix.accuracyMeters)).toEqual([400, 8])
  })
})

describe('position source movement (FR-002, AS-1.3)', () => {
  function started() {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    geolocation.watchFix(north(10))
    return source
  }

  it('queries again after moving more than 50 m once 60 s have passed, the refresh interval (FR-002)', () => {
    started()
    vi.advanceTimersByTime(59_999)
    geolocation.watchFix(north(60))
    expect(queries).toEqual([north(0)])

    vi.advanceTimersByTime(1)
    expect(queries).toEqual([north(0), north(60)])
  })

  it('never queries again for a move of 50 m or less', () => {
    started()
    for (const metres of [20, 40, 50, 30]) {
      vi.advanceTimersByTime(60_000)
      geolocation.watchFix(north(metres))
    }

    expect(queries).toEqual([north(0)])
  })

  it('waits for the end of the 60 s and then queries the latest position', () => {
    started()
    vi.advanceTimersByTime(5000)
    geolocation.watchFix(north(100))
    vi.advanceTimersByTime(5000)
    geolocation.watchFix(north(150))
    expect(queries).toHaveLength(1)

    vi.advanceTimersByTime(49_999)
    expect(queries).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(queries).toEqual([north(0), north(150)])
  })

  it('does not query at the end of the 60 s when the rider came back within 50 m', () => {
    started()
    vi.advanceTimersByTime(5000)
    geolocation.watchFix(north(100))
    geolocation.watchFix(north(20))
    vi.advanceTimersByTime(60_000)
    expect(queries).toHaveLength(1)
  })

  it('follows a rider in a vehicle at most once every 60 s', () => {
    started()
    for (let second = 1; second <= 240; second += 1) {
      vi.advanceTimersByTime(1000)
      geolocation.watchFix(north(second * 15))
    }

    expect(queries).toHaveLength(5)
    for (const [index, time] of queryTimes.slice(1).entries()) {
      expect(time - (queryTimes[index] ?? 0)).toBeGreaterThanOrEqual(60_000)
    }
  })

  it('queries at most once per 60 s when the position flaps around the threshold', () => {
    started()
    for (let step = 1; step <= 120; step += 1) {
      vi.advanceTimersByTime(1000)
      geolocation.watchFix(north(step % 2 === 0 ? 0 : 60))
    }

    expect(queries.length).toBeLessThanOrEqual(3)
    for (const [index, time] of queryTimes.slice(1).entries()) {
      expect(time - (queryTimes[index] ?? 0)).toBeGreaterThanOrEqual(60_000)
    }
  })
})

describe('position source problems (FR-003, FR-023)', () => {
  it('judges an accuracy worse than 100 m as poor', () => {
    expect(isPoorAccuracy(north(0, 100))).toBe(false)
    expect(isPoorAccuracy(north(0, 101))).toBe(true)
  })

  it('reports a denied permission and stops watching', () => {
    startedSource()
    geolocation.cachedError(1)
    expect(problems).toEqual([PositionProblem.Denied])
    expect(geolocation.cleared).toEqual([7])
  })

  it('reports a denied permission that arrives through the watch', () => {
    startedSource()
    geolocation.watchError(1)
    expect(problems).toEqual([PositionProblem.Denied])
    expect(geolocation.cleared).toEqual([7])
  })

  it.each([2, 3])('reports no fix when the position fails with code %i before any fix', (code) => {
    startedSource()
    geolocation.cachedError(code)
    expect(problems).toEqual([PositionProblem.NoFix])
  })

  it('ignores a failure once a fix is known', () => {
    startedSource()
    geolocation.cachedFix(north(0))
    geolocation.watchError(3)
    expect(problems).toEqual([])
  })

  it('stops watching and reports nothing more once stopped', () => {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    geolocation.watchFix(north(10))
    vi.advanceTimersByTime(5000)
    geolocation.watchFix(north(100))
    source.stop()
    vi.advanceTimersByTime(60_000)
    geolocation.watchFix(north(500))

    expect(geolocation.cleared).toEqual([7])
    expect(queries).toEqual([north(0)])
  })
})

describe('position source restart (review cycle 5)', () => {
  it('works again after being stopped, as when the app comes back from the background', () => {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    source.stop()
    source.start()
    geolocation.cachedFix(north(500))
    expect(queries).toEqual([north(0), north(500)])
    expect(geolocation.cleared).toEqual([7])
  })

  it('keeps a single watch when started twice', () => {
    const source = startedSource()
    source.start()
    expect(geolocation.cleared).toEqual([7])
    source.stop()
    expect(geolocation.cleared).toEqual([7, 8])
  })
})
