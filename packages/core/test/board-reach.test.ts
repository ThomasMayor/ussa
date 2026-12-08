import { describe, expect, it } from 'vitest'
import belAirFixture from '../../../apps/web/e2e/fixtures/nearby.bel-air.json' with { type: 'json' }
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import { type Departure, nearbyBoardSchema } from '../src/api-schema.ts'
import { groupByStop, groupWayOuts, sortWayOuts, type WayOut } from '../src/board.ts'
import { effectiveAtMilliseconds } from '../src/departure.ts'
import { Reach } from '../src/enums.ts'
import { judgedWalkingDistanceOf } from '../src/reachability.ts'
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

function bus(overrides: Partial<Departure>): Departure {
  return departure({
    lineId: 'ojp:92006:A',
    lineCode: '6',
    mode: TransportMode.Bus,
    destination: 'Vernier-Village',
    destinationId: 'ch:1:sloid:93177',
    ...overrides,
  })
}

function minutesOf(departures: readonly Departure[]): number[] {
  return departures.map((each) => Math.round((effectiveAtMilliseconds(each) - now) / minute))
}

function minutesUntil(countingAt: number | undefined): number | undefined {
  return countingAt === undefined ? undefined : Math.round((countingAt - now) / minute)
}

function only(rows: readonly WayOut[]): WayOut {
  const [row] = rows

  if (row === undefined || rows.length !== 1) {
    throw new Error(`Expected one row, got ${String(rows.length)}`)
  }

  return row
}

function recorded(fixture: unknown) {
  const board = nearbyBoardSchema.parse(fixture)

  return { departures: board.departures, now: Date.parse(board.generatedAt), stops: board.stops }
}

const recordedBoards = [
  ['nearby.cornavin-bel-air.json', recorded(cornavinBelAirFixture)],
  ['nearby.bel-air.json', recorded(belAirFixture)],
] as const

describe('judgedWalkingDistanceOf (data-model Reach)', () => {
  it('judges from the rider with the walking distance of the stop', () => {
    expect(judgedWalkingDistanceOf(Reach.FromRider, 340)).toBe(340)
    expect(judgedWalkingDistanceOf(Reach.FromRider, 0)).toBe(0)
    expect(judgedWalkingDistanceOf(Reach.FromRider, undefined)).toBeUndefined()
  })

  it('never judges around a place: the distance stays on the stop and counts for nothing', () => {
    expect(judgedWalkingDistanceOf(Reach.NotJudged, 340)).toBeUndefined()
    expect(judgedWalkingDistanceOf(Reach.NotJudged, undefined)).toBeUndefined()
  })
})

describe('groupWayOuts with Reach.NotJudged (clarify answer 2, AS-2.2)', () => {
  it('counts a departure the rider could not walk to as the next one', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(5) }),
      departure({ stopId: far, timetabledAt: at(20) }),
    ]

    const fromRider = only(groupWayOuts(departures, now, stops, Reach.FromRider))
    const notJudged = only(groupWayOuts(departures, now, stops, Reach.NotJudged))

    expect(minutesUntil(fromRider.nextCountingAt)).toBe(20)
    expect(minutesUntil(notJudged.nextCountingAt)).toBe(5)
    expect(minutesOf(notJudged.nextDepartures)).toEqual([5, 20])
  })

  it('attaches the row to the stop whose next departure that is not cancelled comes first, however far it is', () => {
    const departures = [
      departure({ stopId: near, timetabledAt: at(10) }),
      departure({ stopId: far, timetabledAt: at(5) }),
      departure({ stopId: far, timetabledAt: at(30) }),
    ]

    const fromRider = only(groupWayOuts(departures, now, stops, Reach.FromRider))
    const notJudged = only(groupWayOuts(departures, now, stops, Reach.NotJudged))

    expect(fromRider.attachedStopId).toBe(near)
    expect(notJudged.attachedStopId).toBe(far)
    expect(notJudged.otherStops.map(({ stopId }) => stopId)).toEqual([near])
    expect(minutesUntil(notJudged.otherStops[0]?.nextCountingAt)).toBe(10)
  })

  it('keeps the nearer stop when two stops have their next departure at the same time', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(8) }),
      departure({ stopId: near, timetabledAt: at(8) }),
    ]

    expect(only(groupWayOuts(departures, now, stops, Reach.NotJudged)).attachedStopId).toBe(near)
  })

  it('still skips a cancelled departure, which never counts', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(4), cancelled: true }),
      departure({ stopId: far, timetabledAt: at(9) }),
    ]

    const notJudged = only(groupWayOuts(departures, now, stops, Reach.NotJudged))

    expect(minutesUntil(notJudged.nextCountingAt)).toBe(9)
    expect(minutesOf(notJudged.nextDepartures)).toEqual([4, 9])
  })

  it('adds a fourth departure only for cancelled ones, never for a walk', () => {
    const fourTimes = [2, 4, 6, 20].map((minutes) => departure({ stopId: far, timetabledAt: at(minutes) }))
    const threeCancelled = fourTimes.map((each, index) => ({ ...each, cancelled: index < 3 }))

    expect(minutesOf(only(groupWayOuts(fourTimes, now, stops, Reach.FromRider)).nextDepartures)).toEqual([2, 4, 6, 20])
    expect(minutesOf(only(groupWayOuts(fourTimes, now, stops, Reach.NotJudged)).nextDepartures)).toEqual([2, 4, 6])
    expect(minutesOf(only(groupWayOuts(threeCancelled, now, stops, Reach.NotJudged)).nextDepartures)).toEqual([
      2, 4, 6, 20,
    ])
  })

  it('sorts the rows by their next departure that is not cancelled', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(3) }),
      departure({ stopId: far, timetabledAt: at(25) }),
      bus({ stopId: near, timetabledAt: at(7) }),
    ]

    const fromRider = sortWayOuts(groupWayOuts(departures, now, stops, Reach.FromRider))
    const notJudged = sortWayOuts(groupWayOuts(departures, now, stops, Reach.NotJudged))

    expect(fromRider.map(({ lineCode }) => lineCode)).toEqual(['6', '14'])
    expect(notJudged.map(({ lineCode }) => lineCode)).toEqual(['14', '6'])
  })

  it('keeps the departed departure of the last 5 minutes, as around the rider', () => {
    const departures = [
      departure({ stopId: far, timetabledAt: at(-2) }),
      departure({ stopId: far, timetabledAt: at(6) }),
    ]

    const notJudged = only(groupWayOuts(departures, now, stops, Reach.NotJudged))

    expect(minutesOf(notJudged.lastDeparted === undefined ? [] : [notJudged.lastDeparted])).toEqual([-2])
    expect(minutesUntil(notJudged.nextCountingAt)).toBe(6)
  })
})

describe.each(recordedBoards)('reach on the recorded answer %s', (_name, board) => {
  const withoutDistances = board.stops.map(({ id }) => ({ id }))

  it('judges nothing exactly as a board whose stops carry no walking distance', () => {
    expect(groupWayOuts(board.departures, board.now, board.stops, Reach.NotJudged)).toEqual(
      groupWayOuts(board.departures, board.now, withoutDistances, Reach.FromRider),
    )
    expect(groupByStop(board.departures, board.now, board.stops, Reach.NotJudged)).toEqual(
      groupByStop(board.departures, board.now, withoutDistances, Reach.FromRider),
    )
  })

  it('counts, for every stop of every row, its first departure that is not cancelled', () => {
    const rows = groupWayOuts(board.departures, board.now, board.stops, Reach.NotJudged)
    const rowStops: Pick<WayOut, 'nextDepartures' | 'nextCountingAt'>[] = rows.flatMap((row) => [
      row,
      ...row.otherStops,
    ])

    expect(rowStops.length).toBeGreaterThan(0)

    for (const stop of rowStops) {
      const firstNotCancelled = stop.nextDepartures.find(({ cancelled }) => !cancelled)

      expect(stop.nextCountingAt).toBe(
        firstNotCancelled === undefined ? undefined : effectiveAtMilliseconds(firstNotCancelled),
      )
    }
  })

  it('attaches every row to the stop whose counting departure comes first', () => {
    for (const row of groupWayOuts(board.departures, board.now, board.stops, Reach.NotJudged)) {
      const others = row.otherStops.map(({ nextCountingAt }) => nextCountingAt ?? Number.POSITIVE_INFINITY)

      expect(Math.min(row.nextCountingAt ?? Number.POSITIVE_INFINITY, ...others)).toBe(
        row.nextCountingAt ?? Number.POSITIVE_INFINITY,
      )
    }
  })

  it('judges from the rider at least one departure of this answer as too late, so the two reaches differ', () => {
    const fromRider = groupWayOuts(board.departures, board.now, board.stops, Reach.FromRider)
    const notJudged = groupWayOuts(board.departures, board.now, board.stops, Reach.NotJudged)

    expect(fromRider.map(({ key }) => key).sort()).toEqual(notJudged.map(({ key }) => key).sort())
    expect(fromRider).not.toEqual(notJudged)
  })
})

describe('groupByStop follows the same reach', () => {
  const departures = [
    departure({ stopId: far, timetabledAt: at(5) }),
    departure({ stopId: far, timetabledAt: at(20) }),
    bus({ stopId: far, timetabledAt: at(9) }),
    bus({ stopId: far, timetabledAt: at(40) }),
  ]

  function farRows(reach: Reach): (number | undefined)[] {
    const group = groupByStop(departures, now, stops, reach).find(({ stopId }) => stopId === far)

    return (group?.wayOuts ?? []).map(({ nextCountingAt }) => minutesUntil(nextCountingAt))
  }

  it('counts and sorts the rows of each stop by the departures the rider can walk to, from the rider', () => {
    expect(farRows(Reach.FromRider)).toEqual([20, 40])
  })

  it('counts and sorts them by their next departure that is not cancelled, around a place', () => {
    expect(farRows(Reach.NotJudged)).toEqual([5, 9])
  })
})
