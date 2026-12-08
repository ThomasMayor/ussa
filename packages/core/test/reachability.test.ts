import { describe, expect, it } from 'vitest'
import {
  isTooLate,
  nextReachabilityChangeAt,
  walkingMilliseconds,
  walkingMinutesShown,
  walkingSpeedMetersPerHour,
} from '../src/reachability.ts'
import { walkingSpeedMetersPerHour as exportedWalkingSpeed } from '../src/index.ts'

const second = 1000
const minute = 60 * second
const now = Date.parse('2026-11-19T07:31:58.107+01:00')
const at = (offset: number) => new Date(now + offset).toISOString()

function departure(offset: number, cancelled = false) {
  return { timetabledAt: at(offset), cancelled }
}

describe('walkingMilliseconds (FR-006, FR-025: 5 km/h)', () => {
  it('walks 370 m in 4 min 26.4 s', () => {
    expect(walkingMilliseconds(370)).toBe(266_400)
  })

  it('walks 5 km in an hour', () => {
    expect(walkingMilliseconds(5000)).toBe(60 * minute)
  })
})

describe('isTooLate (AS-5.1, FR-025)', () => {
  const walk = 370

  it('marks a departure leaving sooner than the walk as too late', () => {
    expect(isTooLate(departure(266_399), walk, now)).toBe(true)
    expect(isTooLate(departure(30 * second), walk, now)).toBe(true)
    expect(isTooLate(departure(0), walk, now)).toBe(true)
  })

  it('keeps a departure leaving exactly when the rider arrives, or later, reachable', () => {
    expect(isTooLate(departure(266_400), walk, now)).toBe(false)
    expect(isTooLate(departure(5 * minute), walk, now)).toBe(false)
  })

  it('never marks a cancelled departure as too late', () => {
    expect(isTooLate(departure(30 * second, true), walk, now)).toBe(false)
  })

  it('marks nothing too late at a stop without a walking distance (restored board, stop board)', () => {
    expect(isTooLate(departure(30 * second), undefined, now)).toBe(false)
  })

  it('compares the estimated time when there is one', () => {
    const delayed = { timetabledAt: at(minute), estimatedAt: at(6 * minute), cancelled: false }
    expect(isTooLate(delayed, walk, now)).toBe(false)
  })
})

describe('walkingMinutesShown (owner decision of 2026-11-20)', () => {
  it.each([
    [370, 4],
    [416, 4],
    [417, 5],
    [84, 1],
    [20, 1],
    [0, 1],
  ])('shows %i m as %i min, rounded down, at least 1', (meters, minutes) => {
    expect(walkingMinutesShown(meters)).toBe(minutes)
  })
})

describe('nextReachabilityChangeAt (the board turns a departure too late on time)', () => {
  const walkOf = (stopId: string) => (stopId === 'near' ? 370 : undefined)

  function at370(offset: number, cancelled = false) {
    return { ...departure(offset, cancelled), stopId: 'near' }
  }

  it('is the instant just after the rider can no longer make it', () => {
    expect(nextReachabilityChangeAt([at370(10 * minute)], walkOf, now)).toBe(now + 10 * minute - 266_400 + 1)
    expect(nextReachabilityChangeAt([at370(266_400)], walkOf, now)).toBe(now + 1)
  })

  it('takes the earliest over the departures that are still reachable', () => {
    expect(nextReachabilityChangeAt([at370(9 * minute), at370(6 * minute), at370(2 * minute)], walkOf, now)).toBe(
      now + 6 * minute - 266_400 + 1,
    )
  })

  it('ignores cancelled departures, departures already too late and stops without a walking distance', () => {
    expect(
      nextReachabilityChangeAt(
        [at370(6 * minute, true), at370(minute), { ...departure(8 * minute), stopId: 'restored' }],
        walkOf,
        now,
      ),
    ).toBeUndefined()
  })
})

describe('walkingSpeedMetersPerHour (002 T111, quoted by Aide)', () => {
  it('is the 5 km/h the walking times are computed with, exported from the core index', () => {
    expect(walkingSpeedMetersPerHour).toBe(5000)
    expect(exportedWalkingSpeed).toBe(walkingSpeedMetersPerHour)
    expect(walkingMilliseconds(walkingSpeedMetersPerHour)).toBe(60 * minute)
  })
})
