import { afterAll, describe, expect, it, vi } from 'vitest'

vi.stubEnv('TZ', 'America/New_York')
const { clockThresholdMinutes, DepartedMarkKind, departedMarkOf, swissClockTime, TimeDisplayKind, timeDisplayOf } =
  await import('../src/time-display.ts')

afterAll(() => {
  vi.unstubAllEnvs()
})

const minute = 60_000
const second = 1000
const now = Date.parse('2026-11-19T07:31:58.107+01:00')

describe('timeDisplayOf (FR-015)', () => {
  it('says "now" under one minute', () => {
    expect(timeDisplayOf(now + 59 * second, now)).toEqual({ kind: TimeDisplayKind.Now })
    expect(timeDisplayOf(now + 1, now)).toEqual({ kind: TimeDisplayKind.Now })
  })

  it('says "now" for a departure whose time is reached but that has not been dropped yet', () => {
    expect(timeDisplayOf(now, now)).toEqual({ kind: TimeDisplayKind.Now })
  })

  it('counts whole minutes, rounded down, so a time never promises more than the rider has (owner decision of 2026-11-20)', () => {
    expect(timeDisplayOf(now + minute, now)).toEqual({ kind: TimeDisplayKind.Minutes, minutes: 1 })
    expect(timeDisplayOf(now + 3 * minute + 50 * second, now)).toEqual({ kind: TimeDisplayKind.Minutes, minutes: 3 })
    expect(timeDisplayOf(now + 4 * minute - 1, now)).toEqual({ kind: TimeDisplayKind.Minutes, minutes: 3 })
  })

  it('keeps minutes up to 30 minutes, the threshold included', () => {
    expect(clockThresholdMinutes).toBe(30)
    expect(timeDisplayOf(now + 30 * minute + 59 * second, now)).toEqual({ kind: TimeDisplayKind.Minutes, minutes: 30 })
  })

  it('shows the Swiss clock time beyond 30 minutes', () => {
    const at = Date.parse('2026-11-19T08:03:10+01:00')
    expect(Math.floor((at - now) / minute)).toBe(31)
    expect(timeDisplayOf(at, now)).toEqual({ kind: TimeDisplayKind.Clock, clock: '08:03' })
  })

  it('counts minutes on instants across midnight, and shows the next day after midnight as 00:mm', () => {
    const lateEvening = Date.parse('2026-11-19T23:50:00+01:00')
    expect(timeDisplayOf(Date.parse('2026-11-20T00:05:30+01:00'), lateEvening)).toEqual({
      kind: TimeDisplayKind.Minutes,
      minutes: 15,
    })
    expect(timeDisplayOf(Date.parse('2026-11-20T00:35:00+01:00'), lateEvening)).toEqual({
      kind: TimeDisplayKind.Clock,
      clock: '00:35',
    })
  })

  it('counts minutes on instants when the clocks go back (2026-10-25, 03:00 CEST becomes 02:00 CET)', () => {
    const beforeTheChange = Date.parse('2026-10-25T02:50:00+02:00')
    const tenMinutesLater = Date.parse('2026-10-25T02:00:00+01:00')
    expect(timeDisplayOf(tenMinutesLater, beforeTheChange)).toEqual({ kind: TimeDisplayKind.Minutes, minutes: 10 })
    expect(timeDisplayOf(Date.parse('2026-10-25T02:30:00+01:00'), beforeTheChange)).toEqual({
      kind: TimeDisplayKind.Clock,
      clock: '02:30',
    })
  })

  it('counts minutes on instants when the clocks go forward (2027-03-28, 02:00 CET becomes 03:00 CEST)', () => {
    const beforeTheChange = Date.parse('2027-03-28T01:50:00+01:00')
    expect(timeDisplayOf(Date.parse('2027-03-28T03:10:00+02:00'), beforeTheChange)).toEqual({
      kind: TimeDisplayKind.Minutes,
      minutes: 20,
    })
  })
})

describe('swissClockTime (FR-019: Swiss local time)', () => {
  it('runs in a device time zone other than Swiss time', () => {
    expect(new Date(Date.parse('2026-11-19T06:35:12Z')).getHours()).toBe(1)
  })

  it.each([
    ['2026-11-19T06:35:12Z', '07:35', 'winter time'],
    ['2026-07-01T05:00:00Z', '07:00', 'summer time'],
    ['2026-11-19T23:05:00Z', '00:05', 'just after midnight'],
    ['2026-11-19T06:35:59.999Z', '07:35', 'truncated to the minute, not rounded'],
    ['2026-10-25T00:30:00Z', '02:30', 'the first 02:30 of the night the clocks go back'],
    ['2026-10-25T01:30:00Z', '02:30', 'the second 02:30 of that night'],
    ['2027-03-28T01:10:00Z', '03:10', 'just after the clocks go forward'],
  ])('shows %s as %s (%s)', (instant, shown) => {
    expect(swissClockTime(Date.parse(instant))).toBe(shown)
  })
})

describe('departedMarkOf (FR-018, data-model Departure, Round 3 Copy: note line)', () => {
  it('counts the whole minutes since a departure left, at least 1', () => {
    expect(departedMarkOf(now - 30 * second, false, now)).toEqual({ kind: DepartedMarkKind.Departed, minutesAgo: 1 })
    expect(departedMarkOf(now - 3 * minute - 59 * second, false, now)).toEqual({
      kind: DepartedMarkKind.Departed,
      minutesAgo: 3,
    })
  })

  it('labels a cancelled departed mark by its clock time in Swiss time, never "parti", since it did not leave', () => {
    const cancelledAt = Date.parse('2026-11-19T07:28:00+01:00')

    expect(departedMarkOf(cancelledAt, true, now)).toEqual({ kind: DepartedMarkKind.Cancelled, clock: '07:28' })
  })
})
