import { describe, expect, it } from 'vitest'
import type { Departure, KnownTransportMode, Stop } from '../src/index.ts'
import {
  hiddenModesOf,
  isHiddenMode,
  isLastShownMode,
  isServedOnlyByHiddenModes,
  knownTransportModes,
  toggledShownModes,
  TransportMode,
  withoutHiddenModes,
} from '../src/index.ts'

const boat = TransportMode.Boat
const bus = TransportMode.Bus
const tram = TransportMode.Tram

function stop(id: string, modes: TransportMode[]): Stop {
  return { id, name: id, latitude: 46.2, longitude: 6.14, modes }
}

function departure(stopId: string, mode: KnownTransportMode): Departure {
  return {
    stopId,
    lineId: `line-${mode}`,
    directionId: 'H',
    lineCode: '1',
    mode,
    destination: 'Nations',
    destinationId: 'ch:1:sloid:8592',
    timetabledAt: '2026-11-19T07:36:00+01:00',
    cancelled: false,
    extraTrip: false,
    tripId: `trip-${stopId}-${mode}`,
    situationIds: [],
  }
}

describe('hidden modes (FR-014, FR-014b, AS-9.3, AS-9.4)', () => {
  it('hides only the known modes it lists, never Unknown', () => {
    expect(isHiddenMode(boat, [boat])).toBe(true)
    expect(isHiddenMode(bus, [boat])).toBe(false)
    expect(isHiddenMode(TransportMode.Unknown, [bus, tram, TransportMode.Train, boat])).toBe(false)
  })

  it('says a stop is served only by hidden modes when all its modes are hidden', () => {
    expect(isServedOnlyByHiddenModes(stop('pier', [boat]), [boat])).toBe(true)
    expect(isServedOnlyByHiddenModes(stop('hub', [bus, tram]), [tram])).toBe(false)
    expect(isServedOnlyByHiddenModes(stop('hub', [bus, tram]), [bus, tram])).toBe(true)
  })

  it('never says so of a stop with Unknown among its modes (AS-9.3)', () => {
    expect(isServedOnlyByHiddenModes(stop('unknown', [TransportMode.Unknown]), [bus, tram, boat])).toBe(false)
    expect(isServedOnlyByHiddenModes(stop('france', [tram, TransportMode.Unknown]), [tram])).toBe(false)
  })

  it('gives the hidden modes of a choice of shown modes, in the order of the modes', () => {
    expect(hiddenModesOf([...knownTransportModes])).toEqual([])
    expect(hiddenModesOf([bus, tram, TransportMode.Train])).toEqual([boat, TransportMode.CableTransport])
  })

  it('turns a shown mode off and a hidden one on, keeping the order of the modes', () => {
    expect(toggledShownModes([...knownTransportModes], boat)).toEqual([
      bus,
      tram,
      TransportMode.Train,
      TransportMode.CableTransport,
    ])
    expect(toggledShownModes([tram, bus], boat)).toEqual([bus, tram, boat])
  })

  it('keeps the last shown mode on (AS-9.4)', () => {
    expect(isLastShownMode([tram], tram)).toBe(true)
    expect(isLastShownMode([tram], bus)).toBe(false)
    expect(isLastShownMode([tram, bus], tram)).toBe(false)
    expect(toggledShownModes([tram], tram)).toEqual([tram])
    expect(toggledShownModes([tram], bus)).toEqual([bus, tram])
  })

  it('leaves out of a board the departures of hidden modes and the stops served only by them', () => {
    const board = {
      generatedAt: '2026-11-19T06:31:58.107Z',
      stops: [stop('hub', [bus, tram]), stop('pier', [boat]), stop('france', [tram, TransportMode.Unknown])],
      departures: [departure('hub', bus), departure('hub', tram), departure('pier', boat), departure('france', tram)],
      hiddenModes: [],
    }
    expect(withoutHiddenModes(board, [boat, tram])).toEqual({
      ...board,
      stops: [stop('hub', [bus, tram]), stop('france', [tram, TransportMode.Unknown])],
      departures: [departure('hub', bus)],
    })
    expect(withoutHiddenModes(board, [])).toEqual(board)
  })

  it('also leaves out the departures of a removed stop, as the server never asks them (review cycle 13)', () => {
    const board = {
      stops: [stop('hub', [bus]), stop('tram-listed', [tram])],
      departures: [departure('hub', bus), departure('tram-listed', bus)],
    }
    expect(withoutHiddenModes(board, [tram])).toEqual({
      stops: [stop('hub', [bus])],
      departures: [departure('hub', bus)],
    })
  })
})
