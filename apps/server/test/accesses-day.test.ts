import { describe, expect, it } from 'vitest'
import { AccessState, accessStateOf } from '../src/accesses/access-state.ts'

function stateAt(endsOn: string, time: string): AccessState {
  return accessStateOf({ endsOn }, Date.parse(time))
}

describe("an access's end day (006 data-model AccessState, Access.endsOn)", () => {
  it('never ends without an end day', () => {
    expect(accessStateOf({}, Date.parse('2099-12-31T23:59:59+01:00'))).toBe(AccessState.Active)
  })

  it.each([
    ['in winter', '2027-01-31', '2027-01-31T23:59:59.999+01:00', '2027-02-01T00:00:00+01:00'],
    ['in summer', '2027-07-31', '2027-07-31T23:59:59.999+02:00', '2027-08-01T00:00:00+02:00'],
    ['the day summer time starts', '2027-03-28', '2027-03-28T23:59:59.999+02:00', '2027-03-29T00:00:00+02:00'],
    ['the day before summer time starts', '2027-03-27', '2027-03-27T23:59:59.999+01:00', '2027-03-28T00:00:00+01:00'],
    ['the day winter time starts', '2027-10-31', '2027-10-31T23:59:59.999+01:00', '2027-11-01T00:00:00+01:00'],
    ['the day before winter time starts', '2027-10-30', '2027-10-30T23:59:59.999+02:00', '2027-10-31T00:00:00+02:00'],
    ['at the end of a year', '2026-12-31', '2026-12-31T23:59:59.999+01:00', '2027-01-01T00:00:00+01:00'],
  ])('works until the end of that day in Zurich: %s', (_case, endsOn, lastMoment, firstRefusal) => {
    expect(stateAt(endsOn, lastMoment)).toBe(AccessState.Active)
    expect(stateAt(endsOn, firstRefusal)).toBe(AccessState.Ended)
  })

  it('follows the day in Zurich, not in UTC, at 23:59 and 00:01', () => {
    expect(stateAt('2027-01-31', '2027-01-31T22:59:00Z')).toBe(AccessState.Active)
    expect(stateAt('2027-01-31', '2027-01-31T23:01:00Z')).toBe(AccessState.Ended)
    expect(stateAt('2027-07-31', '2027-07-31T21:59:00Z')).toBe(AccessState.Active)
    expect(stateAt('2027-07-31', '2027-07-31T22:01:00Z')).toBe(AccessState.Ended)
  })
})
