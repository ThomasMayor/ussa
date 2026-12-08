import { describe, expect, it } from 'vitest'
import belAirFixture from '../../../apps/web/e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import cornavinFixture from '../../../apps/web/e2e/fixtures/stop-board.cornavin-tpg.json' with { type: 'json' }
import { type Departure, stopBoardSchema } from '../src/api-schema.ts'
import { groupWayOuts, sortWayOuts, type WayOut, wayOutKeys } from '../src/board.ts'
import { Reach } from '../src/enums.ts'
import { effectiveAtMilliseconds, isDeparted } from '../src/departure.ts'
import { TransportMode } from '../src/transport-mode.ts'

const minute = 60_000

function recordedBoard(fixture: unknown) {
  const board = stopBoardSchema.parse(fixture)
  return { departures: board.departures, now: Date.parse(board.generatedAt), stops: board.stops }
}

const belAir = recordedBoard(belAirFixture)
const cornavin = recordedBoard(cornavinFixture)

function rowOf(rows: readonly WayOut[], lineId: string, directionId: string): WayOut {
  const found = rows.find((row) =>
    [...row.nextDepartures, ...(row.lastDeparted === undefined ? [] : [row.lastDeparted])].some(
      (departure) => departure.lineId === lineId && departure.directionId === directionId,
    ),
  )
  if (found === undefined) {
    throw new Error(`No row for ${lineId} ${directionId}`)
  }

  return found
}

function minutesOf(departures: readonly Departure[], now: number): number[] {
  return departures.map((departure) => Math.round((effectiveAtMilliseconds(departure) - now) / 6_000) / 10)
}

const belAirStopIds = [{ id: 'ch:1:sloid:87387' }]

function departure(overrides: Partial<Departure>): Departure {
  const destination = overrides.destination ?? 'Bernex-Vailly'
  return {
    destinationId: `test:${destination}`,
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

describe('groupWayOuts over the recorded Bel-Air and Cornavin boards (AS-2.1, data-model WayOut)', () => {
  it.each([
    ['Bel-Air', belAir],
    ['Cornavin', cornavin],
  ])('gives each line and direction of %s exactly one row', (_stop, { departures, now, stops }) => {
    const rows = groupWayOuts(departures, now, stops, Reach.FromRider)
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
    const pairsPerRow = rows.map(
      (row) =>
        new Set(
          [...row.nextDepartures, ...(row.lastDeparted === undefined ? [] : [row.lastDeparted])].map(
            ({ lineId, directionId }) => `${lineId}|${directionId}`,
          ),
        ),
    )
    const allPairs = pairsPerRow.flatMap((pairs) => [...pairs])
    expect(new Set(allPairs).size).toBe(allPairs.length)
  })

  it.each([
    ['Bel-Air', belAir],
    ['Cornavin', cornavin],
  ])(
    'shows the next 3 departures of %s, plus a 4th only when none of them runs, earliest first, none gone and none beyond the hour, as time passes',
    (_stop, board) => {
      for (const now of [board.now, board.now + 20 * minute, board.now + 45 * minute]) {
        const rows = groupWayOuts(board.departures, now, board.stops, Reach.FromRider)
        expect(rows.length).toBeGreaterThan(0)
        for (const row of rows) {
          const times = row.nextDepartures.map(effectiveAtMilliseconds)
          expect(row.nextDepartures.length).toBeLessThanOrEqual(4)
          if (row.nextDepartures.length === 4) {
            expect(row.nextDepartures.slice(0, 3).every(({ cancelled }) => cancelled)).toBe(true)
            expect(row.nextDepartures[3]?.cancelled).toBe(false)
          }

          expect(times).toEqual([...times].sort((first, second) => first - second))
          for (const time of times) {
            expect(time).toBeGreaterThan(now)
            expect(time).toBeLessThanOrEqual(now + 60 * minute)
          }

          if (row.lastDeparted !== undefined) {
            expect(isDeparted(row.lastDeparted, now)).toBe(true)
          }
        }
      }
    },
  )

  it('gives tram 12 to Lancy-Bachet its next 3 departures (1.6, 7.8 and 9.2 min at the recording)', () => {
    const row = rowOf(groupWayOuts(belAir.departures, belAir.now, belAir.stops, Reach.FromRider), 'ojp:91012:B', 'R')
    expect(minutesOf(row.nextDepartures, belAir.now)).toEqual([1.6, 7.8, 9.2])
    expect(row.lastDeparted).toBeUndefined()
    expect(row).toMatchObject({ mode: TransportMode.Tram, lineCode: '12', attachedStopId: 'ch:1:sloid:87387' })
  })

  it('keeps the cancelled tram 12 to Moillesulaz in its next departures, and the one that just left aside', () => {
    const row = rowOf(groupWayOuts(belAir.departures, belAir.now, belAir.stops, Reach.FromRider), 'ojp:91012:B', 'H')
    expect(minutesOf(row.nextDepartures, belAir.now)).toEqual([1.1, 5.5, 10.9])
    expect(row.nextDepartures.map(({ cancelled }) => cancelled)).toEqual([true, false, false])
    expect(row.lastDeparted === undefined ? undefined : minutesOf([row.lastDeparted], belAir.now)).toEqual([-2])
  })

  it('keeps the most recent of the departures that just left (tram 14 to Bernex left 4.2 and 0.2 min ago)', () => {
    const row = rowOf(groupWayOuts(belAir.departures, belAir.now, belAir.stops, Reach.FromRider), 'ojp:91014:D', 'R')
    expect(row.lastDeparted === undefined ? undefined : minutesOf([row.lastDeparted], belAir.now)).toEqual([-0.2])
    expect(minutesOf(row.nextDepartures, belAir.now)).toEqual([2.9, 8.1, 12])
  })

  it('never gives a departure beyond the next hour, half an hour before the recording', () => {
    const earlier = belAir.now - 30 * minute
    const shown = groupWayOuts(belAir.departures, earlier, belAir.stops, Reach.FromRider).flatMap(
      (row) => row.nextDepartures,
    )
    for (const departure of shown) {
      expect(effectiveAtMilliseconds(departure)).toBeLessThanOrEqual(earlier + 60 * minute)
    }

    expect(belAir.departures.some((departure) => effectiveAtMilliseconds(departure) > earlier + 60 * minute)).toBe(true)
  })

  it('never gives a departure older than 5 minutes, even 20 minutes after the recording', () => {
    const later = belAir.now + 20 * minute
    const shown = groupWayOuts(belAir.departures, later, belAir.stops, Reach.FromRider).flatMap((row) => [
      ...row.nextDepartures,
      ...(row.lastDeparted === undefined ? [] : [row.lastDeparted]),
    ])
    for (const departure of shown) {
      expect(effectiveAtMilliseconds(departure)).toBeGreaterThan(later - 5 * minute)
    }

    expect(belAir.departures.some((departure) => effectiveAtMilliseconds(departure) < later - 5 * minute)).toBe(true)
  })
})

describe('WayOut.lineIds over the recorded boards (data-model WayOut.lineIds)', () => {
  it('gives each row every provider line id of its key on the board, sorted and once', () => {
    for (const board of [belAir, cornavin]) {
      const keyOf = wayOutKeys(board.departures)

      for (const row of groupWayOuts(board.departures, board.now, board.stops, Reach.FromRider)) {
        const ofKey = board.departures.filter((departure) => keyOf(departure) === row.key)

        expect(row.lineIds).toEqual([...new Set(ofKey.map(({ lineId }) => lineId))].sort())
        expect(row.lineIds).toEqual(expect.arrayContaining([...new Set(row.pairs.map((pair) => pair.split('|')[0]))]))
      }
    }
  })
})

describe('wayOutKeys (AS-2.3, AS-2.4, owner decisions of 2026-11-20)', () => {
  it.each([
    ['tram 18', 'ojp:91018:_x0020_', 'H', ['CERN', 'Meyrin, CERN']],
    ['bus 19', 'ojp:92019:C', 'R', ['Vernier-Village', 'Vernier, village']],
    ['bus 2', 'ojp:92002:Q', 'H', ['Cressy', 'Bernex, Cressy']],
  ])(
    'keeps the destination name variants of %s at Bel-Air under one key',
    (_line, lineId, directionId, destinations) => {
      const keyOf = wayOutKeys(belAir.departures)
      const keys = new Set(
        belAir.departures
          .filter((one) => one.lineId === lineId && one.directionId === directionId)
          .map((one) => {
            expect(destinations).toContain(one.destination)
            return keyOf(one)
          }),
      )
      expect(keys.size).toBe(1)
    },
  )

  it('keeps the two directions of a line apart', () => {
    const keyOf = wayOutKeys(belAir.departures)
    const tram12 = belAir.departures.filter((one) => one.lineId === 'ojp:91012:B')
    expect(new Set(tram12.map(keyOf)).size).toBe(2)
  })

  const zurichIr35 = [
    departure({
      stopId: 'ch:1:sloid:3000',
      lineId: 'ojp:91035:B',
      directionId: 'R',
      lineCode: 'IR35',
      mode: TransportMode.Train,
      destination: 'Bern',
      timetabledAt: '2026-11-19T14:53:00Z',
      estimatedAt: '2026-11-19T14:53:30Z',
      tripId: '2026-11-19|ch:1:sjyid:100001:2374-002',
    }),
    departure({
      stopId: 'ch:1:sloid:3000',
      lineId: 'ojp:91035:A',
      directionId: 'H',
      lineCode: 'IR35',
      mode: TransportMode.Train,
      destination: 'Chur',
      timetabledAt: '2026-11-19T15:12:00Z',
      estimatedAt: '2026-11-19T15:13:00Z',
      tripId: '2026-11-19|ch:1:sjyid:100061:2375-002',
    }),
    departure({
      stopId: 'ch:1:sloid:3000',
      lineId: 'ojp:91035:A',
      directionId: 'R',
      lineCode: 'IR35',
      mode: TransportMode.Train,
      destination: 'Bern',
      timetabledAt: '2026-11-19T15:53:00Z',
      estimatedAt: '2026-11-19T15:53:30Z',
      tripId: '2026-11-19|ch:1:sjyid:100061:2376-001',
    }),
    departure({
      stopId: 'ch:1:sloid:3000',
      lineId: 'ojp:91035:B',
      directionId: 'H',
      lineCode: 'IR35',
      mode: TransportMode.Train,
      destination: 'Chur',
      timetabledAt: '2026-11-19T16:12:00Z',
      estimatedAt: '2026-11-19T16:13:00Z',
      tripId: '2026-11-19|ch:1:sjyid:100001:2377-001',
    }),
  ]

  it('merges the provider line refs of one public line and direction (IR35 at Zürich HB, recorded 2026-11-19)', () => {
    const keyOf = wayOutKeys(zurichIr35)
    expect(zurichIr35.map(keyOf)).toEqual(['ojp:91035:A|R', 'ojp:91035:A|H', 'ojp:91035:A|R', 'ojp:91035:A|H'])
  })

  it('shows such a merged line as one row', () => {
    const rows = groupWayOuts(
      zurichIr35,
      Date.parse('2026-11-19T14:54:00Z'),
      [{ id: 'ch:1:sloid:3000' }],
      Reach.FromRider,
    )
    const bern = rows.find((row) => row.key === 'ojp:91035:A|R')
    expect(bern?.lastDeparted?.lineId).toBe('ojp:91035:B')
    expect(bern?.nextDepartures.map(({ lineId }) => lineId)).toEqual(['ojp:91035:A'])
    expect(rows.map(({ key }) => key).sort()).toEqual(['ojp:91035:A|H', 'ojp:91035:A|R'])
  })

  it('lists every provider line id of a merged row, beyond the hour too, sorted and once (WayOut.lineIds)', () => {
    for (const minute of ['14:54', '14:59', '15:20']) {
      const rows = groupWayOuts(
        zurichIr35,
        Date.parse(`2026-11-19T${minute}:00Z`),
        [{ id: 'ch:1:sloid:3000' }],
        Reach.FromRider,
      )

      for (const row of rows) {
        expect(row.lineIds).toEqual(['ojp:91035:A', 'ojp:91035:B'])
      }
    }
  })

  it('hides a split line in all its directions, now and an hour later, whichever row is swiped (FR-023, AS-6.1)', () => {
    const stops = [{ id: 'ch:1:sloid:3000' }]
    const swipeAt = Date.parse('2026-11-19T14:54:00Z')

    for (const swiped of groupWayOuts(zurichIr35, swipeAt, stops, Reach.FromRider)) {
      const kept = zurichIr35.filter((departure) => !swiped.lineIds.includes(departure.lineId))

      for (const later of [swipeAt, Date.parse('2026-11-19T15:20:00Z')]) {
        expect(groupWayOuts(kept, later, stops, Reach.FromRider)).toEqual([])
      }
    }
  })

  it('keeps a replacement bus apart from the train of the same code (L1 at Annemasse, recorded 2026-11-18)', () => {
    const train = departure({
      stopId: '8774549',
      lineId: 'ojp:910L1:A',
      directionId: 'H',
      lineCode: 'L1',
      mode: TransportMode.Train,
      destination: 'Evian-les-Bains',
    })
    const bus = departure({
      stopId: '8774549',
      lineId: 'ojp:920L1:_x0020_',
      directionId: 'H',
      lineCode: 'L1',
      mode: TransportMode.Bus,
      destination: 'Evian-les-Bains',
      tripId: '2026-11-18|bus',
    })
    const keyOf = wayOutKeys([train, bus])
    expect(keyOf(train)).not.toBe(keyOf(bus))
  })

  it('merges by the destination stop, not by its name (bus 3 at Chur, recorded 2026-11-19)', () => {
    const chur: Partial<Departure> = {
      stopId: 'ch:1:sloid:81044',
      lineCode: '3',
      mode: TransportMode.Bus,
      destinationId: 'ch:1:sloid:71847',
    }
    const austrasse = departure({ ...chur, lineId: 'ojp:96260:5', directionId: 'R', destination: 'Chur Austrasse' })
    const commaAustrasse = departure({
      ...chur,
      lineId: 'ojp:92003:K',
      directionId: 'R',
      destination: 'Chur, Austrasse',
      tripId: '2',
    })
    const keyOf = wayOutKeys([austrasse, commaAustrasse])
    expect(keyOf(austrasse)).toBe(keyOf(commaAustrasse))
  })

  it('keeps apart two lines whose destinations share a name but not a stop', () => {
    const first = departure({ lineId: 'a', directionId: 'H', destination: 'Gare', destinationId: 'ch:1:sloid:1' })
    const second = departure({ lineId: 'b', directionId: 'H', destination: 'Gare', destinationId: 'ch:1:sloid:2' })
    const keyOf = wayOutKeys([first, second])
    expect(keyOf(first)).not.toBe(keyOf(second))
  })

  it('merges through a chain of shared destinations', () => {
    const toEvian = departure({ lineId: 'a', directionId: 'H', destination: 'Evian-les-Bains' })
    const toEvianAndThonon = [
      departure({ lineId: 'b', directionId: 'R', destination: 'Evian-les-Bains', tripId: '2' }),
      departure({ lineId: 'b', directionId: 'R', destination: 'Thonon-les-Bains', tripId: '3' }),
    ]
    const toThonon = departure({ lineId: 'c', directionId: 'H', destination: 'Thonon-les-Bains', tripId: '4' })
    const all = [toEvian, ...toEvianAndThonon, toThonon]
    expect(new Set(all.map(wayOutKeys(all)))).toEqual(new Set(['a|H']))
  })
})

describe('groupWayOuts edge cases (data-model WayOut)', () => {
  const now = Date.parse('2026-11-19T07:40:00+01:00')
  const at = (minutes: number) => new Date(now + minutes * minute).toISOString()

  it('keeps the most recent departure of the last 5 minutes, even a cancelled one (owner decision of 2026-11-20)', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(-3), tripId: 'left' }),
        departure({ timetabledAt: at(-1), cancelled: true, tripId: 'cancelled' }),
        departure({ timetabledAt: at(4), tripId: 'next' }),
      ],
      now,
      belAirStopIds,
      Reach.FromRider,
    )
    expect(rows[0]?.lastDeparted?.tripId).toBe('cancelled')
  })

  it('gives a line served by two stops a single row (AS-3.1; the rules are in board-attachment.test.ts)', () => {
    const rows = groupWayOuts(
      [departure({ timetabledAt: at(2) }), departure({ stopId: 'ch:1:sloid:87057', timetabledAt: at(3), tripId: '2' })],
      now,
      [{ id: 'ch:1:sloid:87387' }, { id: 'ch:1:sloid:87057' }],
      Reach.FromRider,
    )
    expect(rows).toHaveLength(1)
  })

  it('drops a line with nothing left in the window', () => {
    expect(
      groupWayOuts(
        [departure({ timetabledAt: at(-6) }), departure({ timetabledAt: at(61), tripId: 'later' })],
        now,
        belAirStopIds,
        Reach.FromRider,
      ),
    ).toEqual([])
  })

  it('prefers a departure that ran to a cancelled one that would have left at the same time, whatever their order', () => {
    const ran = departure({ timetabledAt: at(-2), tripId: 'ran' })
    const cancelled = departure({ timetabledAt: at(-2), cancelled: true, tripId: 'cancelled' })
    expect(groupWayOuts([cancelled, ran], now, belAirStopIds, Reach.FromRider)[0]?.lastDeparted?.tripId).toBe('ran')
    expect(groupWayOuts([ran, cancelled], now, belAirStopIds, Reach.FromRider)[0]?.lastDeparted?.tripId).toBe('ran')
  })

  it('shows the next 3 even when all are cancelled, then the first that runs, and sorts the row by it (owner decisions of 2026-11-20 and 2026-11-21)', () => {
    const rows = groupWayOuts(
      [
        departure({ timetabledAt: at(1), cancelled: true, tripId: 'a' }),
        departure({ timetabledAt: at(8), cancelled: true, tripId: 'b' }),
        departure({ timetabledAt: at(15), cancelled: true, tripId: 'c' }),
        departure({ timetabledAt: at(25), tripId: 'runs' }),
      ],
      now,
      belAirStopIds,
      Reach.FromRider,
    )
    expect(rows[0]?.nextDepartures.map(({ tripId }) => tripId)).toEqual(['a', 'b', 'c', 'runs'])
    expect(rows[0]?.nextCountingAt).toBe(now + 25 * minute)
  })

  it('keeps a line whose only departure in the window is a cancelled one that would have left already', () => {
    const rows = groupWayOuts(
      [departure({ timetabledAt: at(-2), cancelled: true })],
      now,
      belAirStopIds,
      Reach.FromRider,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.lastDeparted?.cancelled).toBe(true)
  })

  it('keeps a line whose only departure just left', () => {
    const rows = groupWayOuts([departure({ timetabledAt: at(-2) })], now, belAirStopIds, Reach.FromRider)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.nextDepartures).toEqual([])
  })
})

describe('sortWayOuts (FR-013)', () => {
  it('orders the Bel-Air rows by their next departure that is not cancelled', () => {
    const rows = sortWayOuts(groupWayOuts(belAir.departures, belAir.now, belAir.stops, Reach.FromRider))
    expect(rows.slice(0, 2).map(({ lineCode }) => lineCode)).toEqual(['92', '14'])
    const firstCatchable = rows.map(
      (row) => row.nextDepartures.find(({ cancelled }) => !cancelled) ?? row.nextDepartures[0],
    )
    const times = firstCatchable.flatMap((next) => (next === undefined ? [] : [effectiveAtMilliseconds(next)]))
    expect(times).toEqual([...times].sort((first, second) => first - second))
  })

  it('places tram 12 to Moillesulaz by its 5.5 min departure, not by the cancelled one at 1.1 min', () => {
    const rows = sortWayOuts(groupWayOuts(belAir.departures, belAir.now, belAir.stops, Reach.FromRider))
    const moillesulaz = rows.findIndex((row) => row.key === 'ojp:91012:B|H')
    const fiveMinutes = rows.findIndex((row) => row.key === 'ojp:92010:H|H')
    expect(moillesulaz).toBeGreaterThan(fiveMinutes)
  })

  it('puts last the rows without a departure to count, then breaks ties by line code', () => {
    const now = Date.parse('2026-11-19T07:40:00+01:00')
    const at = (minutes: number) => new Date(now + minutes * minute).toISOString()
    const rows = sortWayOuts(
      groupWayOuts(
        [
          departure({ lineId: 'gone', lineCode: '1', timetabledAt: at(-2), tripId: 'a' }),
          departure({ lineId: 'cancelled', lineCode: '2', timetabledAt: at(1), cancelled: true, tripId: 'b' }),
          departure({ lineId: 'ten', lineCode: '10', destination: 'X', timetabledAt: at(3), tripId: 'c' }),
          departure({ lineId: 'nine', lineCode: '9', destination: 'Y', timetabledAt: at(3), tripId: 'd' }),
        ],
        now,
        belAirStopIds,
        Reach.FromRider,
      ),
    )
    expect(rows.map(({ lineCode }) => lineCode)).toEqual(['9', '10', '1', '2'])
  })

  it('breaks the remaining ties by key', () => {
    const now = Date.parse('2026-11-19T07:40:00+01:00')
    const at3 = new Date(now + 3 * minute).toISOString()
    const rows = sortWayOuts(
      groupWayOuts(
        [
          departure({ lineId: 'b', destination: 'B', timetabledAt: at3, tripId: '1' }),
          departure({ lineId: 'a', destination: 'A', timetabledAt: at3, tripId: '2' }),
        ],
        now,
        belAirStopIds,
        Reach.FromRider,
      ),
    )
    expect(rows.map(({ key }) => key)).toEqual(['a|R', 'b|R'])
  })
})
