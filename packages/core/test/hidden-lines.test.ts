import { describe, expect, it } from 'vitest'
import belAirFixture from '../../../apps/web/e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import { type Departure, nearbyBoardSchema, stopBoardSchema } from '../src/api-schema.ts'
import { groupWayOuts } from '../src/board.ts'
import { Reach } from '../src/enums.ts'
import { isDeparted, isInDepartureWindow } from '../src/departure.ts'
import {
  type HiddenLine,
  hiddenLineIdsOf,
  hiddenLineOf,
  hiddenLinesOn,
  readHiddenLines,
  sortHiddenLines,
  stopsShowingOnlyHiddenLines,
  withHiddenLine,
  withoutHiddenLine,
  withoutHiddenLines,
} from '../src/hidden-lines.ts'
import { TransportMode } from '../src/transport-mode.ts'

const belAirBoard = stopBoardSchema.parse(belAirFixture)
const belAirNow = Date.parse(belAirBoard.generatedAt)
const nearbyBoard = nearbyBoardSchema.parse(cornavinBelAirFixture)
const nearbyNow = Date.parse(nearbyBoard.generatedAt)

const tram14: HiddenLine = { lineIds: ['ojp:91014:D'], lineCode: '14', mode: TransportMode.Tram }
const tram12: HiddenLine = { lineIds: ['ojp:91012:B'], lineCode: '12', mode: TransportMode.Tram }
const bus3: HiddenLine = { lineIds: ['ojp:91003:A'], lineCode: '3', mode: TransportMode.Bus }
const ir35: HiddenLine = { lineIds: ['ojp:91035:A', 'ojp:91035:B'], lineCode: 'IR35', mode: TransportMode.Train }

function departuresOf(departures: readonly Departure[], lineId: string): Departure[] {
  return departures.filter((departure) => departure.lineId === lineId)
}

describe('readHiddenLines (data-model HiddenLine, FR-007)', () => {
  it('reads valid records in their stored order', () => {
    expect(readHiddenLines([tram14, ir35, bus3])).toEqual([tram14, ir35, bus3])
  })

  it('reads anything that is not a list as no hidden line', () => {
    expect(readHiddenLines(undefined)).toEqual([])
    expect(readHiddenLines(tram14)).toEqual([])
  })

  it('drops each invalid record alone and keeps the others', () => {
    expect(
      readHiddenLines([
        tram14,
        { ...bus3, lineIds: [] },
        { ...bus3, lineIds: ['ojp:91003:A', 'ojp:91003:A'] },
        { ...bus3, lineIds: [''] },
        { ...bus3, lineCode: '' },
        { ...bus3, mode: TransportMode.Unknown },
        { ...bus3, mode: 'Rocket' },
        ir35,
      ]),
    ).toEqual([tram14, ir35])
  })

  it('drops alone a later record that shares a line id with an earlier one', () => {
    expect(readHiddenLines([ir35, tram14, { lineIds: ['ojp:91035:B'], lineCode: 'IR35', mode: 'Train' }])).toEqual([
      ir35,
      tram14,
    ])
  })
})

describe('hiddenLineOf (FR-023)', () => {
  it('takes the line ids, the code and the mode of a swiped row', () => {
    const rows = groupWayOuts(belAirBoard.departures, belAirNow, belAirBoard.stops, Reach.FromRider)
    const tram14Row = rows.find((row) => row.lineCode === '14')

    expect(tram14Row).toBeDefined()

    if (tram14Row !== undefined) {
      expect(hiddenLineOf(tram14Row)).toEqual(tram14)
    }
  })
})

describe('withHiddenLine and withoutHiddenLine (FR-023, AS-6.1, AS-6.4)', () => {
  it('appends a new record', () => {
    expect(withHiddenLine([tram14], bus3)).toEqual([tram14, bus3])
  })

  it('merges a record that shares a line id into the existing one, in its place', () => {
    const half: HiddenLine = { lineIds: ['ojp:91035:B'], lineCode: 'IR35', mode: TransportMode.Train }
    const other: HiddenLine = { lineIds: ['ojp:91035:A', 'ojp:91035:B'], lineCode: 'IR35', mode: TransportMode.Train }

    expect(withHiddenLine([tram14, half, bus3], other)).toEqual([tram14, ir35, bus3])
  })

  it('merges every record the new one touches into one', () => {
    const a: HiddenLine = { lineIds: ['x:A'], lineCode: 'L', mode: TransportMode.Bus }
    const b: HiddenLine = { lineIds: ['x:B'], lineCode: 'L', mode: TransportMode.Bus }

    expect(withHiddenLine([a, tram14, b], { lineIds: ['x:A', 'x:B'], lineCode: 'L', mode: TransportMode.Bus })).toEqual(
      [{ lineIds: ['x:A', 'x:B'], lineCode: 'L', mode: TransportMode.Bus }, tram14],
    )
  })

  it('gives the same list when the line is already hidden', () => {
    const lines = [tram14, ir35]

    expect(withHiddenLine(lines, { lineIds: ['ojp:91035:A'], lineCode: 'IR35', mode: TransportMode.Train })).toBe(lines)
  })

  it('shows a line again by removing its record', () => {
    expect(withoutHiddenLine([tram14, ir35, bus3], ir35)).toEqual([tram14, bus3])
  })

  it('gives the same list when the line is not hidden', () => {
    const lines = [tram14]

    expect(withoutHiddenLine(lines, bus3)).toBe(lines)
  })
})

describe('hiddenLineIdsOf', () => {
  it('gives every hidden line id', () => {
    expect(hiddenLineIdsOf([tram14, ir35])).toEqual(['ojp:91014:D', 'ojp:91035:A', 'ojp:91035:B'])
  })
})

describe('sortHiddenLines (data-model HiddenLine, Paramètres)', () => {
  it('sorts by the mode order, then by the natural French order of the code', () => {
    const bus10: HiddenLine = { lineIds: ['ojp:91010:A'], lineCode: '10', mode: TransportMode.Bus }
    const busE: HiddenLine = { lineIds: ['ojp:910E:A'], lineCode: 'É', mode: TransportMode.Bus }
    const busF: HiddenLine = { lineIds: ['ojp:910F:A'], lineCode: 'F', mode: TransportMode.Bus }
    const boat: HiddenLine = { lineIds: ['ojp:boat'], lineCode: 'M2', mode: TransportMode.Boat }

    expect(sortHiddenLines([boat, ir35, busF, bus10, tram14, busE, bus3, tram12])).toEqual([
      bus3,
      bus10,
      busE,
      busF,
      tram12,
      tram14,
      ir35,
      boat,
    ])
  })
})

describe('withoutHiddenLines (FR-023, constitution II)', () => {
  it('removes the departures of hidden lines in both directions, and keeps every stop', () => {
    const filtered = withoutHiddenLines(belAirBoard, ['ojp:91014:D'])

    expect(departuresOf(belAirBoard.departures, 'ojp:91014:D').map(({ directionId }) => directionId)).toEqual(
      expect.arrayContaining(['H', 'R']),
    )
    expect(departuresOf(filtered.departures, 'ojp:91014:D')).toEqual([])
    expect(filtered.departures).toHaveLength(
      belAirBoard.departures.length - departuresOf(belAirBoard.departures, 'ojp:91014:D').length,
    )
    expect(filtered.stops).toBe(belAirBoard.stops)
  })

  it('keeps the cancelled and just-departed departures of the lines shown', () => {
    const cancelled = belAirBoard.departures.find((departure) => departure.lineId !== 'ojp:91014:D')

    if (cancelled === undefined) {
      throw new Error('The recorded board has no other line')
    }

    const board = {
      ...belAirBoard,
      departures: [...belAirBoard.departures, { ...cancelled, tripId: 'cancelled-trip', cancelled: true }],
    }
    const filtered = withoutHiddenLines(board, ['ojp:91014:D'])

    expect(filtered.departures.some((departure) => departure.tripId === 'cancelled-trip')).toBe(true)
    expect(
      filtered.departures.some((departure) => departure.lineId !== 'ojp:91014:D' && isDeparted(departure, belAirNow)),
    ).toBe(board.departures.some((departure) => departure.lineId !== 'ojp:91014:D' && isDeparted(departure, belAirNow)))
  })

  it('gives the same board when nothing is hidden or nothing matches', () => {
    expect(withoutHiddenLines(belAirBoard, [])).toBe(belAirBoard)
    expect(withoutHiddenLines(belAirBoard, ['ojp:none'])).toBe(belAirBoard)
  })

  it('keeps every stop of a nearby board, even one left without departures', () => {
    const allLineIds = [...new Set(nearbyBoard.departures.map(({ lineId }) => lineId))]
    const filtered = withoutHiddenLines(nearbyBoard, allLineIds)

    expect(filtered.departures).toEqual([])
    expect(filtered.stops).toBe(nearbyBoard.stops)
  })
})

describe('hiddenLinesOn (the notice and the empty card)', () => {
  it('gives the hidden lines that remove at least one in-hour departure from this board', () => {
    const elsewhere: HiddenLine = { lineIds: ['ojp:elsewhere'], lineCode: '99', mode: TransportMode.Bus }

    expect(hiddenLinesOn(belAirBoard.departures, [elsewhere, tram14], belAirNow)).toEqual([tram14])
  })

  it('leaves out a hidden line whose departures here are all beyond the hour', () => {
    const later = belAirBoard.departures
      .filter((departure) => departure.lineId === 'ojp:91014:D')
      .map((departure) => ({ ...departure, timetabledAt: '2026-11-19T12:00:00Z', estimatedAt: '2026-11-19T12:00:00Z' }))

    expect(later.some((departure) => isInDepartureWindow(departure, belAirNow))).toBe(false)
    expect(hiddenLinesOn(later, [tram14], belAirNow)).toEqual([])
  })
})

describe('stopsShowingOnlyHiddenLines (the "by stop" edge case)', () => {
  it('gives the stops whose in-hour departures all belong to hidden lines', () => {
    const [belAir, cornavin] = nearbyBoard.stops

    if (belAir === undefined || cornavin === undefined) {
      throw new Error('The recorded nearby board lacks a stop')
    }

    const belAirLines = nearbyBoard.departures
      .filter((departure) => departure.stopId === belAir.id && isInDepartureWindow(departure, nearbyNow))
      .map(({ lineId, lineCode, mode }) => ({ lineIds: [lineId], lineCode, mode }))

    expect(stopsShowingOnlyHiddenLines(nearbyBoard, belAirLines, nearbyNow)).toEqual([belAir.id])
    expect(stopsShowingOnlyHiddenLines(nearbyBoard, [], nearbyNow)).toEqual([])
  })

  it('never names a stop without any in-hour departure', () => {
    const board = { ...nearbyBoard, departures: [] }

    expect(stopsShowingOnlyHiddenLines(board, [tram14], nearbyNow)).toEqual([])
  })

  it('never names a stop that still shows a line', () => {
    expect(stopsShowingOnlyHiddenLines(nearbyBoard, [tram14], nearbyNow)).toEqual([])
  })
})
