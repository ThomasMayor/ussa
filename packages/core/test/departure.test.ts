import { describe, expect, it } from 'vitest'
import {
  departedWindowMilliseconds,
  departureIdentityOf,
  deviationMinutes,
  effectiveAtMilliseconds,
  isDeparted,
  isExpired,
  isInDepartureWindow,
  nextWindowChangeAt,
  timeSource,
} from '../src/departure.ts'
import { TimeSource } from '../src/enums.ts'

const minute = 60_000
const second = 1000

const lateLine19AtCornavin = {
  timetabledAt: '2026-11-19T06:30:00Z',
  estimatedAt: '2026-11-19T06:32:00Z',
}
const cornavinRequestedAt = Date.parse('2026-11-19T07:31:59.527+01:00')

const line10AtBelAir = { timetabledAt: '2026-11-19T06:23:00Z', estimatedAt: '2026-11-19T06:26:00Z' }
const line7AtBelAir = { timetabledAt: '2026-11-19T06:28:00Z', estimatedAt: '2026-11-19T06:31:36Z' }
const belAirRequestedAt = Date.parse('2026-11-19T07:31:58.107+01:00')

const tram18DelayedAtBelAir = { timetabledAt: '2026-11-18T18:40:00Z', estimatedAt: '2026-11-18T19:11:24Z' }
const tram18EarlyAtPlainpalais = { timetabledAt: '2026-11-18T19:26:00Z', estimatedAt: '2026-11-18T19:09:24Z' }
const timetabledTacBus = { timetabledAt: '2026-11-19T07:40:00+01:00' }

function realTimeAt(timetabledAt: string, deviationInSeconds: number) {
  return { timetabledAt, estimatedAt: new Date(Date.parse(timetabledAt) + deviationInSeconds * second).toISOString() }
}

describe('effectiveAtMilliseconds', () => {
  it('is the estimated time when there is one', () => {
    expect(effectiveAtMilliseconds(lateLine19AtCornavin)).toBe(Date.parse('2026-11-19T06:32:00Z'))
  })

  it('is the timetabled time otherwise', () => {
    expect(effectiveAtMilliseconds(timetabledTacBus)).toBe(Date.parse('2026-11-19T06:40:00Z'))
  })

  it('compares instants, whatever the offset of the timestamp', () => {
    expect(effectiveAtMilliseconds({ timetabledAt: '2026-11-19T07:40:00+01:00' })).toBe(
      effectiveAtMilliseconds({ timetabledAt: '2026-11-19T06:40:00Z' }),
    )
  })
})

describe('timeSource (AS-4.1, AS-4.2)', () => {
  it('is real-time when an estimate is present', () => {
    expect(timeSource(lateLine19AtCornavin)).toBe(TimeSource.RealTime)
  })

  it('is real-time when the estimate equals the timetable', () => {
    expect(timeSource(realTimeAt('2026-11-19T06:30:00Z', 0))).toBe(TimeSource.RealTime)
  })

  it('is timetabled without an estimate, as for every French TAC bus', () => {
    expect(timeSource(timetabledTacBus)).toBe(TimeSource.Timetabled)
  })
})

describe('deviationMinutes (AS-4.1)', () => {
  it('is absent for a timetabled departure', () => {
    expect(deviationMinutes(timetabledTacBus)).toBeUndefined()
  })

  it('is positive for a delay', () => {
    expect(deviationMinutes(lateLine19AtCornavin)).toBe(2)
  })

  it('is negative for an early estimate, shown as provided (spec edge case)', () => {
    expect(deviationMinutes(tram18EarlyAtPlainpalais)).toBe(-17)
  })

  it('compares instants when the two times carry different offsets', () => {
    const mixedOffsets = { timetabledAt: '2026-11-19T07:30:00+01:00', estimatedAt: '2026-11-19T06:33:00Z' }
    expect(deviationMinutes(mixedOffsets)).toBe(3)
  })

  it('is the difference of the minutes the clock shows, both truncated (owner decision of 2026-11-20)', () => {
    expect(deviationMinutes(line7AtBelAir)).toBe(3)
    expect(deviationMinutes(tram18DelayedAtBelAir)).toBe(31)
    expect(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', 89))).toBe(1)
    expect(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', 91))).toBe(1)
    expect(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', 120))).toBe(2)
  })

  it('counts an early estimate by the earlier minute it shows', () => {
    expect(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', -1))).toBe(-1)
    expect(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', -60))).toBe(-1)
    expect(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', -61))).toBe(-2)
  })

  it('truncates a timetabled time that carries seconds, as the clock does', () => {
    expect(deviationMinutes({ timetabledAt: '2026-11-19T06:30:50Z', estimatedAt: '2026-11-19T06:31:10Z' })).toBe(1)
  })

  it('is zero, never negative zero, when the estimate stays within the timetabled minute', () => {
    expect(Object.is(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', 0)), 0)).toBe(true)
    expect(Object.is(deviationMinutes(realTimeAt('2026-11-19T06:30:00Z', 59)), 0)).toBe(true)
    expect(
      Object.is(deviationMinutes({ timetabledAt: '2026-11-19T06:30:40Z', estimatedAt: '2026-11-19T06:30:10Z' }), 0),
    ).toBe(true)
  })
})

describe('isDeparted and isExpired (AS-4.5, FR-018)', () => {
  it('keeps a late departure upcoming after its timetabled time, until its estimate (spec edge case)', () => {
    expect(cornavinRequestedAt).toBeGreaterThan(Date.parse(lateLine19AtCornavin.timetabledAt))
    expect(isDeparted(lateLine19AtCornavin, cornavinRequestedAt)).toBe(false)
    expect(isExpired(lateLine19AtCornavin, cornavinRequestedAt)).toBe(false)
  })

  it('marks as departed a departure whose estimate passed within the last 5 minutes', () => {
    expect(isDeparted(line7AtBelAir, belAirRequestedAt)).toBe(true)
    expect(isExpired(line7AtBelAir, belAirRequestedAt)).toBe(false)
  })

  it('expires a departure that left more than 5 minutes ago, returned by the provider window', () => {
    expect(isDeparted(line10AtBelAir, belAirRequestedAt)).toBe(false)
    expect(isExpired(line10AtBelAir, belAirRequestedAt)).toBe(true)
  })

  it('uses the timetabled time of a timetabled departure', () => {
    const leftAt = effectiveAtMilliseconds(timetabledTacBus)
    expect(isDeparted(timetabledTacBus, leftAt + 2 * minute)).toBe(true)
    expect(isExpired(timetabledTacBus, leftAt + 6 * minute)).toBe(true)
  })

  it('has a window of 5 minutes', () => {
    expect(departedWindowMilliseconds).toBe(5 * minute)
  })

  describe('at the boundaries', () => {
    const leftAt = effectiveAtMilliseconds(lateLine19AtCornavin)

    it('is upcoming at its effective time and before', () => {
      expect(isDeparted(lateLine19AtCornavin, leftAt)).toBe(false)
      expect(isDeparted(lateLine19AtCornavin, leftAt - second)).toBe(false)
      expect(isExpired(lateLine19AtCornavin, leftAt)).toBe(false)
    })

    it('is departed just after its effective time', () => {
      expect(isDeparted(lateLine19AtCornavin, leftAt + 1)).toBe(true)
    })

    it('is still departed, not expired, exactly 5 minutes after', () => {
      expect(isDeparted(lateLine19AtCornavin, leftAt + 5 * minute)).toBe(true)
      expect(isExpired(lateLine19AtCornavin, leftAt + 5 * minute)).toBe(false)
    })

    it('is expired, no longer departed, just after 5 minutes', () => {
      expect(isDeparted(lateLine19AtCornavin, leftAt + 5 * minute + 1)).toBe(false)
      expect(isExpired(lateLine19AtCornavin, leftAt + 5 * minute + 1)).toBe(true)
    })
  })
})

describe('isInDepartureWindow (FR-009: now − 5 min to now + 60 min, inclusive)', () => {
  const at = Date.parse('2026-11-19T07:30:00+01:00')

  it.each([
    [-5 * minute - 1, false],
    [-5 * minute, true],
    [0, true],
    [60 * minute, true],
    [60 * minute + 1, false],
  ])('keeps a departure at now %+i ms: %s', (offset, kept) => {
    expect(isInDepartureWindow({ timetabledAt: new Date(at + offset).toISOString() }, at)).toBe(kept)
  })

  it('uses the estimated time when there is one', () => {
    const late = { timetabledAt: new Date(at - 10 * minute).toISOString(), estimatedAt: new Date(at).toISOString() }
    const early = { timetabledAt: new Date(at).toISOString(), estimatedAt: new Date(at + 61 * minute).toISOString() }
    expect(isInDepartureWindow(late, at)).toBe(true)
    expect(isInDepartureWindow(early, at)).toBe(false)
  })
})

describe('nextWindowChangeAt (review cycle 9: the board changes on time, not at the next tick)', () => {
  const at = (offsetSeconds: number) => ({
    timetabledAt: new Date(belAirRequestedAt + offsetSeconds * second).toISOString(),
  })

  it('is the instant just after a departure leaves, when it becomes departed', () => {
    expect(nextWindowChangeAt([at(20)], belAirRequestedAt)).toBe(belAirRequestedAt + 20 * second + 1)
    expect(nextWindowChangeAt([at(0)], belAirRequestedAt)).toBe(belAirRequestedAt + 1)
  })

  it('is the instant a departed departure expires, 5 minutes after it left', () => {
    expect(nextWindowChangeAt([at(-60)], belAirRequestedAt)).toBe(
      belAirRequestedAt - 60 * second + departedWindowMilliseconds + 1,
    )
  })

  it('is the instant a departure enters the next 60 minutes', () => {
    expect(nextWindowChangeAt([at(61 * 60)], belAirRequestedAt)).toBe(belAirRequestedAt + 60 * second)
  })

  it('takes the earliest change over all the departures, by their effective time', () => {
    const late = { timetabledAt: at(10).timetabledAt, estimatedAt: at(200).timetabledAt }
    expect(nextWindowChangeAt([at(90), late, at(-250)], belAirRequestedAt)).toBe(belAirRequestedAt + 50 * second + 1)
    expect(nextWindowChangeAt([late, at(150)], belAirRequestedAt)).toBe(belAirRequestedAt + 150 * second + 1)
  })

  it('is absent without departures', () => {
    expect(nextWindowChangeAt([], belAirRequestedAt)).toBeUndefined()
  })

  it('is always after now, at each boundary', () => {
    for (const offset of [0, -departedWindowMilliseconds / second, 3600]) {
      expect(nextWindowChangeAt([at(offset)], belAirRequestedAt)).toBeGreaterThan(belAirRequestedAt)
    }
  })
})

describe('departureIdentityOf: one departure is one trip at one stop at one timetabled time', () => {
  const loopLine = {
    tripId: '2026-11-19|ojp:92010:H|1234',
    stopId: 'ch:1:sloid:87387',
    timetabledAt: '2026-11-19T06:23:00Z',
  }

  it('gives the same identity to the same trip at the same stop and time', () => {
    expect(departureIdentityOf({ ...loopLine })).toBe(departureIdentityOf(loopLine))
  })

  it('tells apart the same trip passing the same stop twice, as a loop line does', () => {
    expect(departureIdentityOf({ ...loopLine, timetabledAt: '2026-11-19T06:51:00Z' })).not.toBe(
      departureIdentityOf(loopLine),
    )
  })

  it('tells apart the same trip at two stops, and two trips at the same stop and time', () => {
    expect(departureIdentityOf({ ...loopLine, stopId: 'ch:1:sloid:87057' })).not.toBe(departureIdentityOf(loopLine))
    expect(departureIdentityOf({ ...loopLine, tripId: '2026-11-19|ojp:92010:H|1235' })).not.toBe(
      departureIdentityOf(loopLine),
    )
  })
})
