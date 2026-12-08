import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PositionContinuity, type PositionFix, PositionProblem } from '../../src/position/position-source.ts'
import { positionError } from '../support/fake-geolocation.ts'
import { north, type PositionSourceHarness, positionSourceHarness } from '../support/position-source.ts'

let geolocation: PositionSourceHarness['geolocation']
let queries: PositionSourceHarness['queries']
let fixes: PositionSourceHarness['fixes']
let problems: PositionSourceHarness['problems']
let continuities: PositionSourceHarness['continuities']
let awaited: PositionSourceHarness['awaited']
let newSource: PositionSourceHarness['newSource']
let startedSource: PositionSourceHarness['startedSource']

beforeEach(() => {
  ;({ geolocation, queries, fixes, problems, continuities, awaited, newSource, startedSource } =
    positionSourceHarness())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('position source pause and resume (006 FR-031, data-model Position source)', () => {
  function pausedAfterAFix(...laterFixes: PositionFix[]) {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    geolocation.watchFix(north(0))
    for (const fix of laterFixes) {
      geolocation.watchFix(fix)
    }

    vi.advanceTimersByTime(10_000)
    source.pause()

    return source
  }

  it('stops watching while paused, and ignores what the phone still answers', () => {
    pausedAfterAFix()
    expect(geolocation.cleared).toEqual([7])

    geolocation.watchFix(north(500))
    geolocation.cachedFix(north(500))
    geolocation.watchError(1)
    vi.advanceTimersByTime(120_000)

    expect(queries).toEqual([north(0)])
    expect(fixes).toMatchObject([north(0), north(0)])
    expect(problems).toEqual([])
  })

  it('asks first for a cached position on a resume, as at an open, then watches', () => {
    const source = pausedAfterAFix()
    const locate = vi.spyOn(geolocation, 'getCurrentPosition')
    const watch = vi.spyOn(geolocation, 'watchPosition')
    source.resume()

    expect(locate).toHaveBeenCalledTimes(1)
    expect(locate.mock.calls[0]?.[2]).toMatchObject({ maximumAge: 600_000, enableHighAccuracy: false })
    expect(watch).toHaveBeenCalledTimes(1)
    expect(watch.mock.calls[0]?.[2]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 })
  })

  it('queries nothing after a move of 50 m or less', () => {
    const source = pausedAfterAFix()
    vi.advanceTimersByTime(300_000)
    source.resume()
    geolocation.cachedFix(north(50))
    vi.advanceTimersByTime(1000)
    geolocation.watchFix(north(40))
    vi.advanceTimersByTime(120_000)

    expect(queries).toEqual([north(0)])
  })

  it.each([10_000, 300_000])('queries once, at once, after a move over 50 m made in %i ms', (away) => {
    const source = pausedAfterAFix()
    vi.advanceTimersByTime(away)
    source.resume()
    vi.advanceTimersByTime(500)
    geolocation.cachedFix(north(200))
    expect(queries).toEqual([north(0), north(200)])

    vi.advanceTimersByTime(500)
    geolocation.watchFix(north(260))
    expect(queries).toEqual([north(0), north(200)])

    vi.advanceTimersByTime(59_500)
    expect(queries).toEqual([north(0), north(200), north(260)])
  })

  it('does not take the position it already had for a new one', () => {
    const observedAt = Date.now()
    const source = pausedAfterAFix()
    source.resume()
    geolocation.cachedFix(north(0), observedAt)
    expect(continuities.at(-1)).toBe(PositionContinuity.LastKnown)

    geolocation.watchFix(north(200))
    expect(queries).toEqual([north(0), north(200)])
    expect(continuities.at(-1)).toBe(PositionContinuity.Current)
  })

  it.each([10_000, 300_000])(
    'asks at once for the position of the return, when an older one the phone had kept came first, %i ms later',
    (away) => {
      const source = pausedAfterAFix()
      const whileAway = Date.now() + 5000
      vi.advanceTimersByTime(away)
      source.resume()
      vi.advanceTimersByTime(100)
      geolocation.cachedFix(north(5), whileAway)
      expect(continuities.at(-1)).toBe(PositionContinuity.LastKnown)

      vi.advanceTimersByTime(1000)
      geolocation.watchFix(north(200))
      expect(queries).toEqual([north(0), north(200)])
      expect(continuities.at(-1)).toBe(PositionContinuity.Current)
    },
  )

  it('does not stay on an older position the phone had kept, even when it had moved', () => {
    const source = pausedAfterAFix()
    const whileAway = Date.now() + 60_000
    vi.advanceTimersByTime(300_000)
    source.resume()
    geolocation.cachedFix(north(300), whileAway)
    vi.advanceTimersByTime(1000)
    geolocation.watchFix(north(800))

    expect(queries).toEqual([north(0), north(300), north(800)])
  })

  it('keeps the 60 s rule on a phone whose positions are dated behind its clock', () => {
    const source = pausedAfterAFix()
    const late = 3_600_000
    vi.advanceTimersByTime(2 * late)
    source.resume()
    vi.advanceTimersByTime(3000)
    geolocation.watchFix(north(200), Date.now() - late)
    for (let second = 1; second <= 59; second += 1) {
      vi.advanceTimersByTime(1000)
      geolocation.watchFix(north(200 + second * 10), Date.now() - late)
    }

    expect(queries).toEqual([north(0), north(200)])
  })

  it('asks at the point a waiting query was for when the 2 s of the return end', () => {
    const source = pausedAfterAFix(north(100))
    vi.advanceTimersByTime(20_000)
    source.resume()
    vi.advanceTimersByTime(1999)
    expect(queries).toEqual([north(0)])

    vi.advanceTimersByTime(1)
    expect(queries).toEqual([north(0), north(100)])

    vi.advanceTimersByTime(120_000)
    expect(queries).toEqual([north(0), north(100)])
  })

  it('keeps the moment a waiting query was due when it comes within the 2 s', () => {
    const source = pausedAfterAFix(north(100))
    vi.advanceTimersByTime(49_000)
    source.resume()
    vi.advanceTimersByTime(999)
    expect(queries).toEqual([north(0)])

    vi.advanceTimersByTime(1)
    expect(queries).toEqual([north(0), north(100)])

    vi.advanceTimersByTime(120_000)
    expect(queries).toEqual([north(0), north(100)])
  })

  it('queries nothing while paused when the moment passes, and at once on the resume', () => {
    const source = pausedAfterAFix(north(100))
    vi.advanceTimersByTime(120_000)
    expect(queries).toEqual([north(0)])

    source.resume()
    vi.advanceTimersByTime(0)
    expect(queries).toEqual([north(0), north(100)])
  })

  it('keeps a single watch when resumed twice, and pauses once when paused twice', () => {
    const source = pausedAfterAFix()
    source.resume()
    source.resume()
    expect(geolocation.cleared).toEqual([7])

    source.pause()
    source.pause()
    expect(geolocation.cleared).toEqual([7, 8])
  })

  it('starts when it is resumed without having started, and does nothing when it is paused before', () => {
    const source = newSource()
    source.pause()
    expect(geolocation.currentOptions).toBeUndefined()

    source.resume()
    geolocation.cachedFix(north(0))
    expect(queries).toEqual([north(0)])
  })

  it('refines the first position as an open does when it was paused before any', () => {
    const source = startedSource()
    source.pause()
    source.resume()
    expect(continuities).toEqual([])

    geolocation.cachedFix(north(0, 60))
    geolocation.watchFix(north(80))
    expect(queries).toEqual([north(0, 60), north(80)])
  })

  it('ignores, once resumed, what the phone answers to the search from before the pause', () => {
    const locate = vi.spyOn(geolocation, 'getCurrentPosition')
    const source = startedSource()
    source.pause()
    source.resume()
    locate.mock.calls[0]?.[1]?.(positionError(3))
    expect(problems).toEqual([])

    locate.mock.calls[1]?.[1]?.(positionError(3))
    expect(problems).toEqual([PositionProblem.NoFix])
  })

  it.each([
    ['a refusal', () => undefined],
    [
      'a stop',
      (source: { stop: () => void }) => {
        source.stop()
      },
    ],
  ])('does not look again on a resume after %s', (ending, end) => {
    const source = startedSource()
    geolocation.cachedFix(north(0))
    if (ending === 'a refusal') {
      geolocation.watchError(1)
    }

    end(source)
    const locate = vi.spyOn(geolocation, 'getCurrentPosition')
    source.pause()
    source.resume()

    expect(locate).not.toHaveBeenCalled()
  })
})

describe('position source, the position known from before an absence (006 FR-031)', () => {
  it('says so from the pause to the first position of the return, and not for a silence or an error', () => {
    const source = startedSource()
    geolocation.watchFix(north(0))
    vi.advanceTimersByTime(60_000)
    geolocation.watchError(3)
    expect(awaited).toEqual([])

    source.pause()
    expect(awaited).toEqual([true])

    const whileAway = Date.now() + 1000
    vi.advanceTimersByTime(60_000)
    source.resume()
    geolocation.cachedFix(north(5), whileAway)
    expect(awaited).toEqual([true])

    geolocation.watchFix(north(10))
    expect(awaited).toEqual([true, false])
  })

  it('still says so when the phone repeats, long after the return, the position it already had', () => {
    const observedAt = Date.now()
    const source = startedSource()
    geolocation.watchFix(north(0))
    source.pause()
    vi.advanceTimersByTime(60_000)
    source.resume()
    vi.advanceTimersByTime(10_000)
    geolocation.watchFix(north(0), observedAt)

    expect(awaited).toEqual([true])
  })

  it('takes a position the phone had kept as its first one, as an open does', () => {
    const source = startedSource()
    source.pause()
    const whileAway = Date.now()
    vi.advanceTimersByTime(60_000)
    source.resume()
    geolocation.cachedFix(north(0), whileAway)

    expect(continuities).toEqual([PositionContinuity.LastKnown])
    expect(source.returned()).toBeUndefined()
  })

  it('says nothing of an absence before any position', () => {
    const source = startedSource()
    source.pause()
    source.resume()
    geolocation.watchFix(north(0))

    expect(awaited).toEqual([])
  })
})

describe('position source continuity (006 data-model PositionContinuity)', () => {
  it('says nothing before the first position, then Current once', () => {
    startedSource()
    geolocation.cachedError(2)
    vi.advanceTimersByTime(60_000)
    expect(continuities).toEqual([])

    geolocation.watchFix(north(0))
    geolocation.watchFix(north(10))
    expect(continuities).toEqual([PositionContinuity.Current])
  })

  it.each([2, 3])('is LastKnown on the error %i after a position, and Current again at the next one', (code) => {
    startedSource()
    geolocation.watchFix(north(0))
    geolocation.watchError(code)
    expect(continuities).toEqual([PositionContinuity.Current, PositionContinuity.LastKnown])

    vi.advanceTimersByTime(1000)
    geolocation.watchFix(north(5))
    expect(continuities.at(-1)).toBe(PositionContinuity.Current)
  })

  it('stays Current when only the first rough search fails while the watch answers', () => {
    startedSource()
    geolocation.watchFix(north(0))
    geolocation.cachedError(3)

    expect(continuities).toEqual([PositionContinuity.Current])
  })

  it('is LastKnown for a position the phone had kept for 30 s or more, until the watch gives one', () => {
    startedSource()
    geolocation.cachedFix(north(0), Date.now() - 30_000)
    expect(continuities).toEqual([PositionContinuity.LastKnown])

    geolocation.watchFix(north(0))
    expect(continuities).toEqual([PositionContinuity.LastKnown, PositionContinuity.Current])
  })

  it('is Current for a position kept for less than 30 s, and for any position of the watch, whatever its clock', () => {
    startedSource()
    geolocation.cachedFix(north(0), Date.now() - 29_999)
    expect(continuities).toEqual([PositionContinuity.Current])

    startedSource()
    geolocation.watchFix(north(0), Date.now() - 120_000)
    expect(continuities).toEqual([PositionContinuity.Current, PositionContinuity.Current])
  })

  it('gives each position with the time the phone observed it', () => {
    startedSource()
    const observedAt = Date.now() - 4000
    geolocation.watchFix(north(0), observedAt)

    expect(fixes).toEqual([{ ...north(0), observedAt }])
  })

  it('is LastKnown after 30 s without a position, counted from the last one', () => {
    startedSource()
    geolocation.watchFix(north(0))
    vi.advanceTimersByTime(20_000)
    geolocation.watchFix(north(5))
    vi.advanceTimersByTime(29_999)
    expect(continuities).toEqual([PositionContinuity.Current])

    vi.advanceTimersByTime(1)
    expect(continuities).toEqual([PositionContinuity.Current, PositionContinuity.LastKnown])
  })

  it('is LastKnown from a resume to the next position, and says nothing while paused', () => {
    const source = startedSource()
    geolocation.watchFix(north(0))
    source.pause()
    vi.advanceTimersByTime(60_000)
    expect(continuities).toEqual([PositionContinuity.Current])

    source.resume()
    expect(continuities).toEqual([PositionContinuity.Current, PositionContinuity.LastKnown])

    geolocation.watchFix(north(0))
    expect(continuities.at(-1)).toBe(PositionContinuity.Current)
  })
})

describe('position source when the board is shown again without a pause (001 FR-002, docs/debt.md D80)', () => {
  function movedWithinTheMinute(metres: number) {
    const source = startedSource()
    geolocation.watchFix(north(0))
    vi.advanceTimersByTime(10_000)
    geolocation.watchFix(north(metres))
    expect(queries).toEqual([north(0)])

    return source
  }

  it('asks at the last known position when it is more than 50 m from the last one asked, and not again when due', () => {
    const source = movedWithinTheMinute(60)
    source.boardShownAgain()
    expect(queries).toEqual([north(0), north(60)])

    vi.advanceTimersByTime(120_000)
    expect(queries).toHaveLength(2)
  })

  it('asks nothing for a smaller move, nor before the first position', () => {
    newSource().boardShownAgain()
    startedSource().boardShownAgain()
    expect(queries).toEqual([])

    movedWithinTheMinute(49).boardShownAgain()
    expect(queries).toEqual([north(0)])
  })

  it('asks nothing once the phone has refused the position', () => {
    const source = movedWithinTheMinute(60)
    geolocation.watchError(1)
    source.boardShownAgain()

    expect(queries).toEqual([north(0)])
  })

  it('leaves a paused source and a return in progress to the rule of the return', () => {
    const source = movedWithinTheMinute(60)
    source.pause()
    source.boardShownAgain()
    source.resume()
    source.boardShownAgain()
    expect(queries).toEqual([north(0)])

    vi.advanceTimersByTime(2000)
    expect(queries).toEqual([north(0), north(60)])
  })
})
