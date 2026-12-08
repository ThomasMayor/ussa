import { describe, expect, it } from 'vitest'
import {
  ApiErrorCode,
  BoardFreshness,
  BoardScreenState,
  BoardView,
  SearchRadius,
  TimeSource,
  widerRadiusThan,
} from '../src/enums.ts'
import { isKnownTransportMode, knownTransportModes, TransportMode } from '../src/transport-mode.ts'

describe('TransportMode', () => {
  it('uses the wire values of the HTTP contract and of the stored board', () => {
    expect(Object.values(TransportMode)).toEqual(['Bus', 'Tram', 'Train', 'Boat', 'CableTransport', 'Unknown'])
  })

  it('lists the known modes, which departures carry and the rider can hide, in the mode filter order', () => {
    expect(knownTransportModes).toEqual([
      TransportMode.Bus,
      TransportMode.Tram,
      TransportMode.Train,
      TransportMode.Boat,
      TransportMode.CableTransport,
    ])
  })

  it('never treats Unknown as a known mode', () => {
    expect(isKnownTransportMode(TransportMode.Unknown)).toBe(false)
    expect(knownTransportModes).not.toContain(TransportMode.Unknown)
  })

  it.each([
    TransportMode.Bus,
    TransportMode.Tram,
    TransportMode.Train,
    TransportMode.Boat,
    TransportMode.CableTransport,
  ])('treats %s as a known mode', (mode) => {
    expect(isKnownTransportMode(mode)).toBe(true)
  })
})

describe('the other enums of the data model', () => {
  it('TimeSource', () => {
    expect(Object.values(TimeSource)).toEqual(['RealTime', 'Timetabled'])
  })

  it('BoardFreshness', () => {
    expect(Object.values(BoardFreshness)).toEqual(['Live', 'Stale', 'Offline'])
  })

  it('BoardView', () => {
    expect(Object.values(BoardView)).toEqual(['ByLine', 'ByStop'])
  })

  it('ApiErrorCode uses the codes of the error body', () => {
    expect(Object.values(ApiErrorCode)).toEqual([
      'InvalidRequest',
      'Unauthorized',
      'ProviderUnavailable',
      'QuotaReached',
      'StopIndexUnavailable',
      'MapUnavailable',
      'ServerError',
    ])
  })

  it('BoardScreenState has one state per screen of FR-023', () => {
    expect(Object.values(BoardScreenState)).toEqual([
      'NotActivated',
      'Locating',
      'Loading',
      'Live',
      'Stale',
      'Offline',
      'LocationDenied',
      'NoPositionFix',
      'NoStopNearby',
      'ProviderUnavailable',
      'QuotaReached',
      'ServerError',
      'EmptyBoard',
      'StopNotFound',
    ])
  })

  it('SearchRadius holds the radius and its two widen steps, in metres (FR-005, FR-028)', () => {
    expect([SearchRadius.Nearby, SearchRadius.Wider, SearchRadius.Widest]).toEqual([300, 600, 1000])
  })

  it('widens 300 m to 600 m, then to 1,000 m, and no further (FR-028)', () => {
    expect(widerRadiusThan(SearchRadius.Nearby)).toBe(SearchRadius.Wider)
    expect(widerRadiusThan(SearchRadius.Wider)).toBe(SearchRadius.Widest)
    expect(widerRadiusThan(SearchRadius.Widest)).toBeUndefined()
  })
})
