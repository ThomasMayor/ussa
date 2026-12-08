import { describe, expect, it } from 'vitest'
import type { Departure } from '../src/api-schema.ts'
import { groupByStop, groupWayOuts, type WayOut } from '../src/board.ts'
import { Reach } from '../src/enums.ts'
import { TransportMode } from '../src/transport-mode.ts'

const minute = 60_000
const belAirStopIds = [{ id: 'ch:1:sloid:87387' }]

function departure(overrides: Partial<Departure>): Departure {
  return {
    destinationId: 'test:Bernex-Vailly',
    stopId: 'ch:1:sloid:87387',
    lineId: 'ojp:91014:D',
    directionId: 'R',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'Bernex-Vailly',
    timetabledAt: '2026-11-19T07:40:00+01:00',
    cancelled: false,
    extraTrip: false,
    tripId: '2026-11-19|1',
    situationIds: [],
    ...overrides,
  }
}

describe('groupWayOuts adds the first departure that counts when none of the next 3 does (FR-011, owner decision of 2026-11-21)', () => {
  const now = Date.parse('2026-11-19T07:40:00+01:00')
  const at = (minutes: number) => new Date(now + minutes * minute).toISOString()
  const farBelAir = [{ id: 'ch:1:sloid:87387', walkingDistanceMeters: 400 }]
  const tripsOf = (row: WayOut | undefined) => row?.nextDepartures.map(({ tripId }) => tripId)

  it('adds it after 3 departures that are all too late', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), tripId: 'late-1' }),
        departure({ timetabledAt: at(2), tripId: 'late-2' }),
        departure({ timetabledAt: at(3), tripId: 'late-3' }),
        departure({ timetabledAt: at(10), tripId: 'counts' }),
        departure({ timetabledAt: at(12), tripId: 'after' }),
      ],
      now,
      farBelAir,
      Reach.FromRider,
    )
    expect(tripsOf(rows[0])).toEqual(['late-1', 'late-2', 'late-3', 'counts'])
    expect(rows[0]?.nextCountingAt).toBe(now + 10 * minute)
  })

  it('adds it after a mix of cancelled and too-late departures', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), tripId: 'late' }),
        departure({ timetabledAt: at(6), cancelled: true, tripId: 'cancelled' }),
        departure({ timetabledAt: at(4), tripId: 'late-too' }),
        departure({ timetabledAt: at(9), tripId: 'counts' }),
      ],
      now,
      farBelAir,
      Reach.FromRider,
    )
    expect(tripsOf(rows[0])).toEqual(['late', 'late-too', 'cancelled', 'counts'])
  })

  it('adds nothing when one of the next 3 counts, even after two that do not', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), tripId: 'late' }),
        departure({ timetabledAt: at(2), cancelled: true, tripId: 'cancelled' }),
        departure({ timetabledAt: at(7), tripId: 'counts' }),
        departure({ timetabledAt: at(9), tripId: 'next' }),
      ],
      now,
      farBelAir,
      Reach.FromRider,
    )
    expect(tripsOf(rows[0])).toEqual(['late', 'cancelled', 'counts'])
  })

  it('adds nothing when no departure counts within the hour', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), tripId: 'late-1' }),
        departure({ timetabledAt: at(2), tripId: 'late-2' }),
        departure({ timetabledAt: at(3), tripId: 'late-3' }),
        departure({ timetabledAt: at(61), tripId: 'beyond' }),
      ],
      now,
      farBelAir,
      Reach.FromRider,
    )
    expect(tripsOf(rows[0])).toEqual(['late-1', 'late-2', 'late-3'])
    expect(rows[0]?.nextCountingAt).toBeUndefined()
  })

  it('adds nothing when fewer than 3 departures are left and none counts', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), cancelled: true, tripId: 'a' }),
        departure({ timetabledAt: at(2), cancelled: true, tripId: 'b' }),
      ],
      now,
      belAirStopIds,
      Reach.FromRider,
    )
    expect(tripsOf(rows[0])).toEqual(['a', 'b'])
  })

  it('treats nothing as too late on a board without walking distances, so 3 close departures need no 4th', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), tripId: 'a' }),
        departure({ timetabledAt: at(2), tripId: 'b' }),
        departure({ timetabledAt: at(3), tripId: 'c' }),
        departure({ timetabledAt: at(10), tripId: 'd' }),
      ],
      now,
      belAirStopIds,
      Reach.FromRider,
    )
    expect(tripsOf(rows[0])).toEqual(['a', 'b', 'c'])
  })

  it('applies the same rule to each other stop of a row and in the by-stop view', () => {
    const near = { id: 'ch:1:sloid:87057', walkingDistanceMeters: 50 }
    const far = { id: 'ch:1:sloid:87387', walkingDistanceMeters: 400 }
    const departures = [
      departure({ stopId: near.id, timetabledAt: at(2), tripId: 'near' }),
      departure({ timetabledAt: at(1), tripId: 'far-late-1' }),
      departure({ timetabledAt: at(2), tripId: 'far-late-2' }),
      departure({ timetabledAt: at(3), tripId: 'far-late-3' }),
      departure({ timetabledAt: at(20), tripId: 'far-counts' }),
    ]
    const rows = groupWayOuts(departures, now, [near, far], Reach.FromRider)
    expect(rows[0]?.attachedStopId).toBe(near.id)
    expect(rows[0]?.otherStops[0]?.nextDepartures.map(({ tripId }) => tripId)).toEqual([
      'far-late-1',
      'far-late-2',
      'far-late-3',
      'far-counts',
    ])
    const farGroup = groupByStop(departures, now, [near, far], Reach.FromRider).find(({ stopId }) => stopId === far.id)
    expect(tripsOf(farGroup?.wayOuts[0])).toEqual(['far-late-1', 'far-late-2', 'far-late-3', 'far-counts'])
  })

  it.each([
    ['cancelled, on a board without walking distances', belAirStopIds, true],
    ['too late, at a stop 400 m away', [{ id: 'ch:1:sloid:87387', walkingDistanceMeters: 400 }], false],
  ])(
    'adds the first departure that counts, not the 4th upcoming, when the 4th and 5th do not count either (%s)',
    (_case, stops, cancelled) => {
      const rows = groupWayOuts(
        [
          departure({ timetabledAt: at(1), cancelled, tripId: 'first' }),
          departure({ timetabledAt: at(2), cancelled, tripId: 'second' }),
          departure({ timetabledAt: at(3), cancelled, tripId: 'third' }),
          departure({ timetabledAt: at(3.5), cancelled, tripId: 'fourth' }),
          departure({ timetabledAt: at(4), cancelled, tripId: 'fifth' }),
          departure({ timetabledAt: at(12), tripId: 'counts' }),
        ],
        now,
        stops,
        Reach.FromRider,
      )
      expect(tripsOf(rows[0])).toEqual(['first', 'second', 'third', 'counts'])
      expect(rows[0]?.nextCountingAt).toBe(now + 12 * minute)
    },
  )

  it('attaches a row to the stop whose 4th time is the earliest to count, and shows it there', () => {
    const near = { id: 'ch:1:sloid:87057', walkingDistanceMeters: 300 }
    const far = { id: 'ch:1:sloid:87387', walkingDistanceMeters: 600 }
    const rows = groupWayOuts(
      [
        departure({ stopId: near.id, timetabledAt: at(1), tripId: 'near-late-1' }),
        departure({ stopId: near.id, timetabledAt: at(2), tripId: 'near-late-2' }),
        departure({ stopId: near.id, timetabledAt: at(3), tripId: 'near-late-3' }),
        departure({ stopId: near.id, timetabledAt: at(8), tripId: 'near-counts' }),
        departure({ timetabledAt: at(20), tripId: 'far-counts' }),
      ],
      now,
      [near, far],
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(near.id)
    expect(tripsOf(rows[0])).toEqual(['near-late-1', 'near-late-2', 'near-late-3', 'near-counts'])
    expect(rows[0]?.otherStops.map(({ stopId }) => stopId)).toEqual([far.id])
  })

  it.each([
    [
      'a kept board, without walking distances',
      (departures: Departure[], time: number, stops: { id: string }[]) =>
        groupWayOuts(departures, time, stops, Reach.FromRider),
    ],
    [
      'a stop board, by stop',
      (departures: Departure[], time: number, stops: { id: string }[]) =>
        groupByStop(departures, time, stops, Reach.FromRider).flatMap(({ wayOuts }) => wayOuts),
    ],
  ])('shows the first departure that counts as a 4th time on %s, after 3 cancelled ones', (_case, group) => {
    const rows = group(
      [
        departure({ timetabledAt: at(1), cancelled: true, tripId: 'cancelled-1' }),
        departure({ timetabledAt: at(2), cancelled: true, tripId: 'cancelled-2' }),
        departure({ timetabledAt: at(3), cancelled: true, tripId: 'cancelled-3' }),
        departure({ timetabledAt: at(9), tripId: 'counts' }),
      ],
      now,
      belAirStopIds,
    )
    expect(tripsOf(rows[0])).toEqual(['cancelled-1', 'cancelled-2', 'cancelled-3', 'counts'])
    expect(rows[0]?.nextCountingAt).toBe(now + 9 * minute)
  })
})
