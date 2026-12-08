import { describe, expect, it } from 'vitest'
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import { type Departure, nearbyBoardSchema } from '../src/api-schema.ts'
import { groupByStop, groupWayOuts } from '../src/board.ts'
import { Reach } from '../src/enums.ts'
import { effectiveAtMilliseconds } from '../src/departure.ts'
import { TransportMode } from '../src/transport-mode.ts'

const minute = 60_000
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const plainpalais = 'ch:1:sloid:87907'
const now = Date.parse('2026-11-19T07:40:00+01:00')
const at = (minutes: number) => new Date(now + minutes * minute).toISOString()

function departure(overrides: Partial<Departure>): Departure {
  return {
    stopId: belAir,
    lineId: 'ojp:91014:D',
    directionId: 'H',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'Meyrin-Gravière',
    destinationId: 'ch:1:sloid:89002',
    timetabledAt: at(5),
    cancelled: false,
    extraTrip: false,
    tripId: '2026-11-19|1',
    situationIds: [],
    ...overrides,
  }
}

const nearestFirst = [
  { id: belAir, walkingDistanceMeters: 20 },
  { id: cornavin, walkingDistanceMeters: 370 },
  { id: plainpalais, walkingDistanceMeters: 540 },
]

describe('groupByStop (AS-6.1, FR-026, data-model BoardView.ByStop)', () => {
  it('lists every nearby stop, nearest first, even one without departures', () => {
    const groups = groupByStop([departure({ stopId: cornavin, tripId: 'a' })], now, nearestFirst, Reach.FromRider)
    expect(groups.map(({ stopId }) => stopId)).toEqual([belAir, cornavin, plainpalais])
  })

  it('marks a stop without any departure in the hour as empty (spec edge case "empty stop")', () => {
    const groups = groupByStop([departure({ stopId: cornavin, tripId: 'a' })], now, nearestFirst, Reach.FromRider)
    expect(groups.map(({ wayOuts }) => wayOuts.length)).toEqual([0, 1, 0])
  })

  it("shows a line served by two stops under each of them, with that stop's own departures and no other stop", () => {
    const groups = groupByStop(
      [
        departure({ stopId: belAir, timetabledAt: at(3), tripId: 'a' }),
        departure({ stopId: cornavin, timetabledAt: at(8), tripId: 'b' }),
        departure({ stopId: cornavin, timetabledAt: at(-2), tripId: 'c' }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    const [atBelAir, atCornavin] = groups
    expect(atBelAir?.wayOuts.map(({ attachedStopId }) => attachedStopId)).toEqual([belAir])
    expect(atBelAir?.wayOuts[0]?.nextDepartures.map(({ tripId }) => tripId)).toEqual(['a'])
    expect(atBelAir?.wayOuts[0]?.lastDeparted).toBeUndefined()
    expect(atCornavin?.wayOuts.map(({ attachedStopId }) => attachedStopId)).toEqual([cornavin])
    expect(atCornavin?.wayOuts[0]?.nextDepartures.map(({ tripId }) => tripId)).toEqual(['b'])
    expect(atCornavin?.wayOuts[0]?.lastDeparted?.tripId).toBe('c')
    for (const group of groups) {
      for (const wayOut of group.wayOuts) {
        expect(wayOut.otherStops).toEqual([])
      }
    }
  })

  it('keeps one row per line and direction within a stop, sorted by the next reachable departure there', () => {
    const groups = groupByStop(
      [
        departure({ stopId: cornavin, timetabledAt: at(2), tripId: 'too-late' }),
        departure({ stopId: cornavin, timetabledAt: at(12), tripId: 'reachable' }),
        departure({
          stopId: cornavin,
          lineId: 'ojp:91015:A',
          lineCode: '15',
          destination: 'Nations',
          destinationId: 'ch:1:sloid:8592',
          timetabledAt: at(6),
          tripId: 'fifteen',
        }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    expect(groups[1]?.wayOuts.map(({ lineCode }) => lineCode)).toEqual(['15', '14'])
  })

  it('places the departures of a stop missing from the stop list after the listed stops', () => {
    const groups = groupByStop(
      [departure({ stopId: 'ch:1:sloid:99999', tripId: 'a' })],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    expect(groups.map(({ stopId }) => stopId)).toEqual([belAir, cornavin, plainpalais, 'ch:1:sloid:99999'])
  })

  it('regroups the recorded Cornavin + Bel-Air board without losing or duplicating a departure shown', () => {
    const board = nearbyBoardSchema.parse(cornavinBelAirFixture)
    const recordedNow = Date.parse(board.generatedAt)
    const byLine = groupWayOuts(board.departures, recordedNow, board.stops, Reach.FromRider)
    const byStop = groupByStop(board.departures, recordedNow, board.stops, Reach.FromRider)
    const shownByLine = byLine.flatMap((row) => [
      ...row.nextDepartures,
      ...row.otherStops.flatMap(({ nextDepartures }) => nextDepartures),
    ])
    const shownByStop = byStop.flatMap(({ wayOuts }) => wayOuts.flatMap(({ nextDepartures }) => nextDepartures))
    const identity = (departure: Departure) =>
      `${departure.stopId}|${departure.tripId}|${String(effectiveAtMilliseconds(departure))}`
    expect(shownByStop.map(identity).sort()).toEqual(shownByLine.map(identity).sort())
    expect(byStop.map(({ stopId }) => stopId)).toEqual(board.stops.map(({ id }) => id))
  })
})
