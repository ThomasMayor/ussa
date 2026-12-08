import { describe, expect, it } from 'vitest'
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import cornavinBothFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-both.json' with { type: 'json' }
import { type Departure, nearbyBoardSchema } from '../src/api-schema.ts'
import { groupWayOuts, sortWayOuts, type WayOut } from '../src/board.ts'
import { Reach } from '../src/enums.ts'
import { effectiveAtMilliseconds } from '../src/departure.ts'
import { TransportMode } from '../src/transport-mode.ts'

const minute = 60_000
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const station = 'ch:1:sloid:1008'

function recordedNearbyBoard(fixture: unknown) {
  const board = nearbyBoardSchema.parse(fixture)
  return {
    departures: board.departures,
    now: Date.parse(board.generatedAt),
    stops: board.stops,
  }
}

const cornavinBelAir = recordedNearbyBoard(cornavinBelAirFixture)
const cornavinBoth = recordedNearbyBoard(cornavinBothFixture)

function rowWithPair(rows: readonly WayOut[], pair: string): WayOut {
  const found = rows.find((row) => row.pairs.includes(pair))
  if (found === undefined) {
    throw new Error(`No row for ${pair}`)
  }

  return found
}

function minutesUntil(at: number | undefined, now: number): number | undefined {
  return at === undefined ? undefined : Math.round((at - now) / 6_000) / 10
}

function minutesOf(departures: readonly Departure[], now: number): number[] {
  return departures.map((departure) => Math.round((effectiveAtMilliseconds(departure) - now) / 6_000) / 10)
}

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

describe('groupWayOuts attachment over the recorded Cornavin + Bel-Air board (AS-3.1, AS-5.2, FR-010)', () => {
  const rows = groupWayOuts(cornavinBelAir.departures, cornavinBelAir.now, cornavinBelAir.stops, Reach.FromRider)

  it('shows each line and direction once, however many stops serve it', () => {
    const pairs = rows.flatMap((row) => row.pairs)
    expect(new Set(pairs).size).toBe(pairs.length)
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length)
  })

  it('attaches tram 14 to Meyrin at Bel-Air, whose next reachable departure (4.4 min) beats Cornavin (5.0 min)', () => {
    const tram14 = rowWithPair(rows, 'ojp:91014:D|H')
    expect(tram14.attachedStopId).toBe(belAir)
    expect(minutesOf(tram14.nextDepartures, cornavinBelAir.now)).toEqual([0.3, 4.4, 11.5])
    expect(minutesUntil(tram14.nextCountingAt, cornavinBelAir.now)).toBe(4.4)
    expect(minutesUntil(tram14.otherStops[0]?.nextCountingAt, cornavinBelAir.now)).toBe(5)
    expect(tram14.otherStops.map(({ stopId }) => stopId)).toEqual([cornavin])
    expect(minutesOf(tram14.otherStops[0]?.nextDepartures ?? [], cornavinBelAir.now)).toEqual([1.7, 5, 9.1])
  })

  it('attaches bus 10 to the airport at Cornavin (8.7 min against 11.6 at Bel-Air, the 0.4 and 4.0 min ones out of reach)', () => {
    const bus10 = rowWithPair(rows, 'ojp:92010:H|R')
    expect(bus10.attachedStopId).toBe(cornavin)
    expect(minutesUntil(bus10.nextCountingAt, cornavinBelAir.now)).toBe(8.7)
    expect(minutesUntil(bus10.otherStops[0]?.nextCountingAt, cornavinBelAir.now)).toBe(11.6)
    expect(bus10.otherStops.map(({ stopId }) => stopId)).toEqual([belAir])
  })

  it('gives each row the next departures of its attached stop only', () => {
    for (const row of rows) {
      for (const departure of row.nextDepartures) {
        expect(departure.stopId).toBe(row.attachedStopId)
      }
    }
  })

  it('attaches each row to the stop whose next reachable departure is the earliest', () => {
    for (const row of rows) {
      const attachedAt = row.nextCountingAt ?? Number.POSITIVE_INFINITY
      for (const other of row.otherStops) {
        expect(attachedAt).toBeLessThanOrEqual(other.nextCountingAt ?? Number.POSITIVE_INFINITY)
      }
    }
  })
})

describe('groupWayOuts attachment rules (data-model WayOut.attachedStopId)', () => {
  const nearestFirst = [{ id: belAir }, { id: cornavin }]

  it('skips a cancelled departure when choosing the stop', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: belAir, timetabledAt: at(2), cancelled: true, tripId: 'cancelled' }),
        departure({ stopId: belAir, timetabledAt: at(12), tripId: 'later' }),
        departure({ stopId: cornavin, timetabledAt: at(4), tripId: 'runs' }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.attachedStopId).toBe(cornavin)
    expect(rows[0]?.nextCountingAt).toBe(now + 4 * minute)
  })

  it('prefers a farther stop where a departure runs to a nearer one where every departure ahead is cancelled', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: belAir, timetabledAt: at(2), cancelled: true, tripId: 'a' }),
        departure({ stopId: cornavin, timetabledAt: at(9), tripId: 'b' }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(cornavin)
  })

  it('breaks a tie by the nearest stop', () => {
    const tied = [
      departure({ stopId: cornavin, timetabledAt: at(4), tripId: 'a' }),
      departure({ stopId: belAir, timetabledAt: at(4), tripId: 'b' }),
    ]
    expect(groupWayOuts(tied, now, [{ id: belAir }, { id: cornavin }], Reach.FromRider)[0]?.attachedStopId).toBe(belAir)
    expect(groupWayOuts(tied, now, [{ id: cornavin }, { id: belAir }], Reach.FromRider)[0]?.attachedStopId).toBe(
      cornavin,
    )
  })

  it('attaches to the nearest stop when no departure runs at any stop', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: cornavin, timetabledAt: at(2), cancelled: true, tripId: 'a' }),
        departure({ stopId: belAir, timetabledAt: at(6), cancelled: true, tripId: 'b' }),
      ],
      now,
      [{ id: cornavin }, { id: belAir }],
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(cornavin)
    expect(rows[0]?.nextCountingAt).toBeUndefined()
  })

  it('attaches to the nearest stop a line whose departures have all just left', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: cornavin, timetabledAt: at(-1), tripId: 'a' }),
        departure({ stopId: belAir, timetabledAt: at(-3), tripId: 'b' }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(belAir)
    expect(rows[0]?.lastDeparted?.tripId).toBe('b')
    expect(rows[0]?.otherStops[0]?.lastDeparted?.tripId).toBe('a')
  })

  it('lists the other stops nearest first, each with its own next departures and departed one', () => {
    const third = 'ch:1:sloid:87058'
    const rows = groupWayOuts(
      [
        departure({ stopId: third, timetabledAt: at(3), tripId: 'a' }),
        departure({ stopId: cornavin, timetabledAt: at(7), tripId: 'b' }),
        departure({ stopId: cornavin, timetabledAt: at(-2), tripId: 'c' }),
        departure({ stopId: belAir, timetabledAt: at(9), tripId: 'd' }),
      ],
      now,
      [{ id: belAir }, { id: cornavin }, { id: third }],
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(third)
    expect(rows[0]?.lastDeparted).toBeUndefined()
    expect(rows[0]?.otherStops.map(({ stopId }) => stopId)).toEqual([belAir, cornavin])
    expect(rows[0]?.otherStops[1]?.nextDepartures.map(({ tripId }) => tripId)).toEqual(['b'])
    expect(rows[0]?.otherStops[1]?.lastDeparted?.tripId).toBe('c')
  })

  it('places a stop missing from the stop list after the listed ones', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: 'ch:1:sloid:99999', timetabledAt: at(4), tripId: 'a' }),
        departure({ stopId: belAir, timetabledAt: at(4), tripId: 'b' }),
      ],
      now,
      [{ id: belAir }],
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(belAir)
  })

  it('merges a line across stops when its provider refs differ, and lists every merged pair', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: belAir, lineId: 'ojp:91035:B', directionId: 'R', timetabledAt: at(3), tripId: 'a' }),
        departure({ stopId: cornavin, lineId: 'ojp:91035:A', directionId: 'R', timetabledAt: at(5), tripId: 'b' }),
      ],
      now,
      nearestFirst,
      Reach.FromRider,
    )
    expect(rows).toHaveLength(1)
    expect([...(rows[0]?.pairs ?? [])].sort()).toEqual(['ojp:91035:A|R', 'ojp:91035:B|R'])
  })

  it('sorts merged rows by the departure of their attached stop', () => {
    const rows = sortWayOuts(
      groupWayOuts(
        [
          departure({ stopId: cornavin, timetabledAt: at(2), tripId: 'a' }),
          departure({ stopId: belAir, timetabledAt: at(8), tripId: 'b' }),
          departure({
            lineId: 'other',
            lineCode: '12',
            destinationId: 'x',
            stopId: belAir,
            timetabledAt: at(5),
            tripId: 'c',
          }),
        ],
        now,
        nearestFirst,
        Reach.FromRider,
      ),
    )
    expect(rows.map(({ lineCode }) => lineCode)).toEqual(['14', '12'])
  })
})

describe('groupWayOuts on a station and a nearby urban stop (AS-3.3)', () => {
  it('lists the departures of the Genève station and of the gare Cornavin stop in one board', () => {
    const rows = groupWayOuts(cornavinBoth.departures, cornavinBoth.now, cornavinBoth.stops, Reach.FromRider)
    const attached = new Set(rows.map(({ attachedStopId }) => attachedStopId))
    expect(attached).toEqual(new Set([station, cornavin]))
    expect(rows.some((row) => row.mode === TransportMode.Train && row.attachedStopId === station)).toBe(true)
    expect(rows.some((row) => row.mode === TransportMode.Tram && row.attachedStopId === cornavin)).toBe(true)
  })
})

describe('groupWayOuts skips the departures the rider cannot reach on foot (AS-5.2, FR-010, FR-025)', () => {
  const farBelAir = { id: belAir, walkingDistanceMeters: 400 }
  const nearCornavin = { id: cornavin, walkingDistanceMeters: 100 }

  it('attaches a line to the stop whose next reachable departure is the earliest', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: belAir, timetabledAt: at(3), tripId: 'too-late' }),
        departure({ stopId: belAir, timetabledAt: at(10), tripId: 'later' }),
        departure({ stopId: cornavin, timetabledAt: at(5), tripId: 'reachable' }),
      ],
      now,
      [farBelAir, nearCornavin],
      Reach.FromRider,
    )
    expect(rows[0]?.attachedStopId).toBe(cornavin)
    expect(rows[0]?.nextCountingAt).toBe(now + 5 * minute)
    expect(rows[0]?.otherStops[0]?.nextCountingAt).toBe(now + 10 * minute)
  })

  it('keeps a too-late departure among the next departures shown', () => {
    const rows = groupWayOuts(
      [
        departure({ stopId: belAir, timetabledAt: at(3), tripId: 'too-late' }),
        departure({ stopId: belAir, timetabledAt: at(10), tripId: 'later' }),
      ],
      now,
      [farBelAir],
      Reach.FromRider,
    )
    expect(rows[0]?.nextDepartures.map(({ tripId }) => tripId)).toEqual(['too-late', 'later'])
    expect(rows[0]?.nextCountingAt).toBe(now + 10 * minute)
  })

  it('sorts rows by their next reachable departure', () => {
    const rows = sortWayOuts(
      groupWayOuts(
        [
          departure({ stopId: belAir, timetabledAt: at(2), tripId: 'a' }),
          departure({ stopId: belAir, timetabledAt: at(9), tripId: 'b' }),
          departure({
            lineId: 'other',
            lineCode: '12',
            destinationId: 'x',
            stopId: belAir,
            timetabledAt: at(6),
            tripId: 'c',
          }),
        ],
        now,
        [farBelAir],
        Reach.FromRider,
      ),
    )
    expect(rows.map(({ lineCode }) => lineCode)).toEqual(['12', '14'])
  })

  it('puts last a row whose departures are all out of reach, and attaches it to the nearest stop', () => {
    const rows = sortWayOuts(
      groupWayOuts(
        [
          departure({ stopId: cornavin, timetabledAt: at(1), tripId: 'a' }),
          departure({ stopId: belAir, timetabledAt: at(2), tripId: 'b' }),
          departure({
            lineId: 'other',
            lineCode: '12',
            destinationId: 'x',
            stopId: belAir,
            timetabledAt: at(20),
            tripId: 'c',
          }),
        ],
        now,
        [nearCornavin, farBelAir],
        Reach.FromRider,
      ),
    )
    expect(rows.map(({ lineCode }) => lineCode)).toEqual(['12', '14'])
    expect(rows[1]?.nextCountingAt).toBeUndefined()
    expect(rows[1]?.attachedStopId).toBe(cornavin)
  })

  it('treats every departure as reachable at a stop without a walking distance', () => {
    const rows = groupWayOuts(
      [departure({ stopId: belAir, timetabledAt: at(1), tripId: 'a' })],
      now,
      [{ id: belAir }],
      Reach.FromRider,
    )
    expect(rows[0]?.nextCountingAt).toBe(now + minute)
  })
})
