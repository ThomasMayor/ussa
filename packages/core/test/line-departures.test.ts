import { describe, expect, it } from 'vitest'
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import belAirStopBoardFixture from '../../../apps/web/e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import { type Departure, nearbyBoardSchema, stopBoardSchema } from '../src/api-schema.ts'
import { groupWayOuts, wayOutKeys } from '../src/board.ts'
import { effectiveAtMilliseconds, isInDepartureWindow } from '../src/departure.ts'
import { Reach, TimeSource } from '../src/enums.ts'
import { type LineDepartures, lineDeparturesOf } from '../src/line-departures.ts'
import { TransportMode } from '../src/transport-mode.ts'

const minute = 60_000
const near = 'ch:1:sloid:87387'
const far = 'ch:1:sloid:87057'
const now = Date.parse('2026-11-19T07:40:00+01:00')
const at = (minutes: number) => new Date(now + minutes * minute).toISOString()
const stops = [
  { id: near, walkingDistanceMeters: 100 },
  { id: far, walkingDistanceMeters: 1000 },
]
const tram14 = 'ojp:91014:D|H'

function departure(overrides: Partial<Departure>): Departure {
  return {
    stopId: near,
    lineId: 'ojp:91014:D',
    directionId: 'H',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'Meyrin-Gravière',
    destinationId: 'ch:1:sloid:89002',
    timetabledAt: at(5),
    cancelled: false,
    extraTrip: false,
    tripId: `trip ${JSON.stringify(overrides)}`,
    situationIds: [],
    ...overrides,
  }
}

function listed(lines: LineDepartures | undefined): [string, number][] {
  return (lines?.departures ?? []).map(({ departure: each, stopId }) => [
    stopId,
    Math.round((effectiveAtMilliseconds(each) - now) / minute),
  ])
}

function linesOf(departures: readonly Departure[], stopIds: readonly string[], reach = Reach.FromRider) {
  return lineDeparturesOf({ stops, departures }, [tram14], stopIds, now, reach)
}

describe('lineDeparturesOf (data-model Line departures, FR-016, AS-4.1)', () => {
  it('lists the departures of the row at its stops in one order by effective time, each with its stop', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(12) }),
      departure({ stopId: near, timetabledAt: at(7) }),
      departure({ stopId: near, timetabledAt: at(31), estimatedAt: at(9) }),
      departure({ stopId: far, timetabledAt: at(3) }),
    ]

    expect(listed(linesOf(departures, [near, far]))).toEqual([
      [far, 3],
      [near, 7],
      [near, 9],
      [far, 12],
    ])
  })

  it('names the line and its mode, and the key of the row', () => {
    const lines = linesOf([departure({})], [near])

    expect(lines).toMatchObject({ wayOutKey: tram14, lineCode: '14', mode: TransportMode.Tram })
  })

  it('lists the departures at the given stops only (a "by stop" row or a stop board: its stop alone)', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(3) }),
      departure({ stopId: near, timetabledAt: at(7) }),
    ]

    expect(listed(linesOf(departures, [near]))).toEqual([[near, 7]])
    expect(listed(linesOf(departures, [far]))).toEqual([[far, 3]])
  })

  it('leaves out the other direction and the other lines', () => {
    const departures = [
      departure({ timetabledAt: at(4) }),
      departure({
        timetabledAt: at(5),
        directionId: 'R',
        destination: 'Bernex-Vailly',
        destinationId: 'ch:1:sloid:93085',
      }),
      departure({ timetabledAt: at(6), lineId: 'ojp:91012:B', lineCode: '12', destinationId: 'ch:1:sloid:89111' }),
    ]

    expect(listed(linesOf(departures, [near]))).toEqual([[near, 4]])
  })

  it("lists the board's window: the next 60 minutes, the last minute included", () => {
    const departures = [departure({ timetabledAt: at(60) }), departure({ timetabledAt: at(61) })]

    expect(listed(linesOf(departures, [near]))).toEqual([[near, 60]])
  })

  it('puts the stop given first before the other when two departures leave at the same time', () => {
    const departures = [
      departure({ stopId: near, timetabledAt: at(8) }),
      departure({ stopId: far, timetabledAt: at(8) }),
    ]

    expect(listed(linesOf(departures, [far, near]))).toEqual([
      [far, 8],
      [near, 8],
    ])
    expect(listed(linesOf(departures, [near, far]))).toEqual([
      [near, 8],
      [far, 8],
    ])
  })
})

describe('lineDeparturesOf, the departed departures (constitution II, FR-017, AS-4.2)', () => {
  it("keeps each stop's most recent departed departure of the last 5 minutes, flagged, and drops the earlier ones", () => {
    const departures = [
      departure({ stopId: near, timetabledAt: at(-4) }),
      departure({ stopId: near, timetabledAt: at(-1) }),
      departure({ stopId: far, timetabledAt: at(-3) }),
      departure({ stopId: near, timetabledAt: at(6) }),
    ]
    const lines = linesOf(departures, [near, far])

    expect(listed(lines)).toEqual([
      [far, -3],
      [near, -1],
      [near, 6],
    ])
    expect(lines?.departures.map(({ state }) => state.departed)).toEqual([true, true, false])
    expect(listed(linesOf([...departures].reverse(), [near, far]))).toEqual(listed(lines))
  })

  it('drops a departure that left more than 5 minutes ago, and counts one leaving now as still to come', () => {
    const departures = [
      departure({ timetabledAt: at(-6) }),
      departure({ timetabledAt: at(-5) }),
      departure({ timetabledAt: at(0) }),
    ]
    const lines = linesOf(departures, [near])

    expect(listed(lines)).toEqual([
      [near, -5],
      [near, 0],
    ])
    expect(lines?.departures.map(({ state }) => state.departed)).toEqual([true, false])
  })

  it('prefers, of two departed at the same time, the one that ran over the cancelled one', () => {
    const departures = [
      departure({ timetabledAt: at(-2), cancelled: true, tripId: 'cancelled' }),
      departure({ timetabledAt: at(-2), tripId: 'ran' }),
    ]

    expect(linesOf(departures, [near])?.departures.map(({ departure: each }) => each.tripId)).toEqual(['ran'])
  })
})

describe('lineDeparturesOf, the cues of each departure (AS-4.2)', () => {
  it('says real time or timetabled, and the deviation in clock minutes', () => {
    const departures = [
      departure({ timetabledAt: at(5) }),
      departure({ timetabledAt: at(10), estimatedAt: at(13) }),
      departure({ timetabledAt: at(20), estimatedAt: at(20) }),
    ]

    expect(linesOf(departures, [near])?.departures.map(({ state }) => state)).toEqual([
      { timeSource: TimeSource.Timetabled, cancelled: false, departed: false, tooLate: false },
      { timeSource: TimeSource.RealTime, deviationMinutes: 3, cancelled: false, departed: false, tooLate: false },
      { timeSource: TimeSource.RealTime, deviationMinutes: 0, cancelled: false, departed: false, tooLate: false },
    ])
  })

  it('keeps a cancelled departure, flagged, and never too late', () => {
    const departures = [departure({ stopId: far, timetabledAt: at(2), cancelled: true })]

    expect(linesOf(departures, [far])?.departures.map(({ state }) => state)).toEqual([
      { timeSource: TimeSource.Timetabled, cancelled: true, departed: false, tooLate: false },
    ])
  })

  it("marks a departure too late by its own stop's walking distance, from the rider", () => {
    const departures = [
      departure({ stopId: near, timetabledAt: at(2) }),
      departure({ stopId: far, timetabledAt: at(2) }),
      departure({ stopId: far, timetabledAt: at(11) }),
      departure({ stopId: far, timetabledAt: at(12) }),
      departure({ stopId: far, timetabledAt: at(-1) }),
    ]
    const lines = linesOf(departures, [near, far])

    expect(lines?.departures.map(({ stopId, state }) => [stopId, state.tooLate, state.departed])).toEqual([
      [far, false, true],
      [near, false, false],
      [far, true, false],
      [far, true, false],
      [far, false, false],
    ])
  })

  it('never marks a departure too late around a place', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(2) }),
      departure({ stopId: far, timetabledAt: at(11) }),
    ]

    expect(linesOf(departures, [far], Reach.NotJudged)?.departures.map(({ state }) => state.tooLate)).toEqual([
      false,
      false,
    ])
  })

  it('never marks a departure too late at a stop without a walking distance (a stop board)', () => {
    const lines = lineDeparturesOf(
      { stops: [{ id: far }], departures: [departure({ stopId: far, timetabledAt: at(1) })] },
      [tram14],
      [far],
      now,
      Reach.FromRider,
    )

    expect(lines?.departures.map(({ state }) => state.tooLate)).toEqual([false])
  })
})

describe('lineDeparturesOf, the key of the row across answers (002 merged keys, edge case "the line leaves the board")', () => {
  const ir35: Partial<Departure> = {
    lineCode: 'IR35',
    mode: TransportMode.Train,
    destination: 'Chur',
    destinationId: 'ch:1:sloid:9000',
    directionId: 'H',
  }
  const first = departure({ ...ir35, lineId: 'ojp:91035:B', timetabledAt: at(8) })
  const second = departure({ ...ir35, lineId: 'ojp:91035:C', timetabledAt: at(38) })
  const earlier = departure({ ...ir35, lineId: 'ojp:91035:A', timetabledAt: at(4) })

  const rowPairs = ['ojp:91035:B|H', 'ojp:91035:C|H']

  it('collects every line id of a merged row', () => {
    const lines = lineDeparturesOf({ stops, departures: [second, first] }, rowPairs, [near], now, Reach.FromRider)

    expect(lines?.departures.map(({ departure: each }) => each.lineId)).toEqual(['ojp:91035:B', 'ojp:91035:C'])
    expect(lines).toMatchObject({ wayOutKey: 'ojp:91035:B|H', lineCode: 'IR35', mode: TransportMode.Train })
    expect(groupWayOuts([second, first], now, stops, Reach.FromRider).map(({ pairs }) => pairs)).toEqual([rowPairs])
  })

  it('still finds the row when a later answer gives it another key, and says the key it has now', () => {
    const later = { stops, departures: [second, first, earlier] }

    expect(wayOutKeys(later.departures)(first)).toBe('ojp:91035:A|H')

    const lines = lineDeparturesOf(later, rowPairs, [near], now, Reach.FromRider)

    expect(lines?.wayOutKey).toBe('ojp:91035:A|H')
    expect(lines?.departures.map(({ departure: each }) => each.lineId)).toEqual([
      'ojp:91035:A',
      'ojp:91035:B',
      'ojp:91035:C',
    ])
  })

  it('still finds the row once the line id that named it has left the answer (constitution II: never "no departure" while one runs)', () => {
    const lines = lineDeparturesOf({ stops, departures: [second] }, rowPairs, [near], now, Reach.FromRider)

    expect(lines).toMatchObject({ wayOutKey: 'ojp:91035:C|H', lineCode: 'IR35', mode: TransportMode.Train })
    expect(lines?.departures.map(({ departure: each }) => each.lineId)).toEqual(['ojp:91035:C'])
  })

  it('follows the first of its line ids still served when the provider no longer gives them one destination', () => {
    const elsewhere = { ...second, destination: 'St. Gallen', destinationId: 'ch:1:sloid:6000' }
    const split = { stops, departures: [elsewhere, first] }

    expect(lineDeparturesOf(split, rowPairs, [near], now, Reach.FromRider)?.departures).toHaveLength(1)
    expect(lineDeparturesOf(split, rowPairs, [near], now, Reach.FromRider)?.wayOutKey).toBe('ojp:91035:B|H')
    expect(lineDeparturesOf(split, [...rowPairs].reverse(), [near], now, Reach.FromRider)?.wayOutKey).toBe(
      'ojp:91035:C|H',
    )
  })

  it('gives nothing when the answer holds no departure of the row: the line has left the board', () => {
    expect(linesOf([], [near])).toBeUndefined()
    expect(linesOf([first], [near])).toBeUndefined()
    expect(lineDeparturesOf({ stops, departures: [first] }, [], [near], now, Reach.FromRider)).toBeUndefined()
  })

  it('gives an empty list when the answer holds the row but nothing of it in the hour at these stops', () => {
    expect(linesOf([departure({ timetabledAt: at(75) })], [near])).toMatchObject({
      wayOutKey: tram14,
      lineCode: '14',
      departures: [],
    })
    expect(linesOf([departure({ stopId: far, timetabledAt: at(5) })], [near])?.departures).toEqual([])
    expect(linesOf([departure({ timetabledAt: at(5) })], [])?.departures).toEqual([])
  })
})

describe('lineDeparturesOf on the recorded answers', () => {
  const nearby = nearbyBoardSchema.parse(cornavinBelAirFixture)
  const nearbyNow = Date.parse(nearby.generatedAt)
  const stopBoard = stopBoardSchema.parse(belAirStopBoardFixture)
  const stopBoardNow = Date.parse(stopBoard.generatedAt)

  it('lists tram 14 to Meyrin at Bel-Air and Cornavin: every departure of its row in the window, in time order', () => {
    const lines = lineDeparturesOf(nearby, [tram14], [near, far], nearbyNow, Reach.FromRider)
    const keyOf = wayOutKeys(nearby.departures)
    const expected = nearby.departures.filter(
      (each) =>
        keyOf(each) === tram14 && isInDepartureWindow(each, nearbyNow) && effectiveAtMilliseconds(each) >= nearbyNow,
    )
    const upcoming = (lines?.departures ?? []).filter(({ state }) => !state.departed)
    const times = (lines?.departures ?? []).map(({ departure: each }) => effectiveAtMilliseconds(each))

    expect(upcoming).toHaveLength(expected.length)
    expect(upcoming.length).toBeGreaterThan(6)
    expect(new Set(upcoming.map(({ stopId }) => stopId))).toEqual(new Set([near, far]))
    expect(times).toEqual([...times].sort((first, second) => first - second))
    expect((lines?.departures ?? []).every(({ departure: each, stopId }) => each.stopId === stopId)).toBe(true)
  })

  it('starts, at the stop the row is attached to, with the departures the row shows', () => {
    const [row] = groupWayOuts(nearby.departures, nearbyNow, nearby.stops, Reach.FromRider).filter(
      ({ key }) => key === tram14,
    )
    const lines = lineDeparturesOf(nearby, [tram14], [near, far], nearbyNow, Reach.FromRider)
    const atAttached = (lines?.departures ?? [])
      .filter(({ stopId, state }) => stopId === row?.attachedStopId && !state.departed)
      .map(({ departure: each }) => each)

    expect(row).toBeDefined()
    expect(atAttached.slice(0, 3)).toEqual(row?.nextDepartures.slice(0, 3))
  })

  it('marks some of them too late from the rider and none around a place', () => {
    const fromRider = lineDeparturesOf(nearby, [tram14], [near, far], nearbyNow, Reach.FromRider)
    const notJudged = lineDeparturesOf(nearby, [tram14], [near, far], nearbyNow, Reach.NotJudged)

    expect(fromRider?.departures.some(({ state }) => state.tooLate)).toBe(true)
    expect(notJudged?.departures.some(({ state }) => state.tooLate)).toBe(false)
    expect(notJudged?.departures.map(({ departure: each }) => each)).toEqual(
      fromRider?.departures.map(({ departure: each }) => each),
    )
  })

  it('lists the same line at Bel-Air alone from its stop board, nothing too late', () => {
    const lines = lineDeparturesOf(stopBoard, [tram14], [near], stopBoardNow, Reach.FromRider)

    expect(lines?.departures.length).toBeGreaterThan(3)
    expect(lines?.departures.every(({ stopId, state }) => stopId === near && !state.tooLate)).toBe(true)
  })
})
