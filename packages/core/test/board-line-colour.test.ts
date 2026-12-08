import { describe, expect, it } from 'vitest'
import type { Departure } from '../src/api-schema.ts'
import { groupByStop, groupWayOuts } from '../src/board.ts'
import { Reach } from '../src/enums.ts'
import { TransportMode } from '../src/transport-mode.ts'

const minute = 60_000
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const now = Date.parse('2026-11-19T07:40:00+01:00')
const at = (minutes: number) => new Date(now + minutes * minute).toISOString()
const tpgEight = '#A05909'

function departure(overrides: Partial<Departure>): Departure {
  return {
    stopId: belAir,
    lineId: 'ojp:88008:A',
    directionId: 'H',
    lineCode: '8',
    mode: TransportMode.Bus,
    destination: 'OMS',
    destinationId: 'ch:1:sloid:8000',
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
]

describe('WayOut.lineColour (FR-011a, data-model WayOut, owner decision 42)', () => {
  it('takes the line colour of the departure the row takes its mode and line code from', () => {
    const rows = groupWayOuts([departure({ lineColour: tpgEight })], now, nearestFirst, Reach.FromRider)

    expect(rows[0]?.lineColour).toBe(tpgEight)
  })

  it('has no line colour when that departure has none, so the badge takes the mode colour', () => {
    const rows = groupWayOuts([departure({})], now, nearestFirst, Reach.FromRider)

    expect(rows[0]).toBeDefined()
    expect(Object.keys(rows[0] ?? {})).not.toContain('lineColour')
  })

  it('keeps the colour of the departure that creates the row when the row mixes operators, as the key has no operator', () => {
    const rows = groupWayOuts(
      [
        departure({ lineId: 'ojp:87_TAC:8', tripId: 'tac', timetabledAt: at(3) }),
        departure({ lineColour: tpgEight, tripId: 'tpg', timetabledAt: at(6) }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]?.nextDepartures.map(({ tripId }) => tripId)).toEqual(['tac', 'tpg'])
    expect(Object.keys(rows[0] ?? {})).not.toContain('lineColour')
  })

  it('takes the colour of the first departure even when it is not the next time of the row', () => {
    const rows = groupWayOuts(
      [
        departure({ lineColour: tpgEight, tripId: 'tpg', timetabledAt: at(9) }),
        departure({ lineId: 'ojp:87_TAC:8', tripId: 'tac', timetabledAt: at(4) }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )

    expect(rows[0]?.lineColour).toBe(tpgEight)
  })

  it('gives every stop of the by-stop view the colour of the row, not one taken per stop', () => {
    const groups = groupByStop(
      [
        departure({ lineId: 'ojp:87_TAC:8', tripId: 'near' }),
        departure({ lineColour: tpgEight, stopId: cornavin, tripId: 'far', timetabledAt: at(12) }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )

    expect(groups.map(({ wayOuts }) => wayOuts.length)).toEqual([1, 1])
    for (const { wayOuts } of groups) {
      for (const row of wayOuts) {
        expect(Object.keys(row)).not.toContain('lineColour')
      }
    }
  })

  it('gives the colour to the row of each stop in the by-stop view', () => {
    const groups = groupByStop(
      [
        departure({ lineColour: tpgEight, tripId: 'near' }),
        departure({ lineColour: tpgEight, stopId: cornavin, tripId: 'far', timetabledAt: at(12) }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )

    expect(groups.map(({ wayOuts }) => wayOuts.map(({ lineColour }) => lineColour))).toEqual([[tpgEight], [tpgEight]])
  })
})
