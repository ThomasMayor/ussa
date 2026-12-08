import { TransportMode } from '@nearby-departures/core'
import { act, cleanup, renderHook, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ArrivalKind,
  type HistoryEntry,
  historyEntryOf,
  type Launch,
  LineOrigin,
  type ReturnTarget,
  ReturnTargetKind,
  type Screen,
  ScreenKind,
  StartScreenWay,
  useScreenHistory,
} from '../../src/app/use-screen-history.ts'

const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const board: Screen = { kind: ScreenKind.Board }
const plainpalais: Screen = {
  kind: ScreenKind.Stop,
  stopId: 'ch:1:sloid:87907',
  stopName: 'Genève, Plainpalais',
  stopModes: [TransportMode.Tram],
  startWay: StartScreenWay.None,
}
const tram14: Screen = {
  kind: ScreenKind.Line,
  origin: { kind: LineOrigin.Nearby },
  pairs: ['ojp:91014:D|R', 'ojp:91014:D|H'],
  stopIds: [belAir, cornavin],
  title: 'Bernex-Vailly',
  titleDestinationId: 'ch:1:sloid:4405',
  mode: TransportMode.Tram,
  lineCode: '14',
  lineColour: '#5A1E82',
}
const tram12AtPlainpalais: Screen = {
  kind: ScreenKind.Line,
  origin: { kind: LineOrigin.Stop, stopId: 'ch:1:sloid:87907' },
  pairs: ['ojp:91012:D|R'],
  stopIds: ['ch:1:sloid:87907'],
  title: 'Moillesulaz',
  titleDestinationId: 'ch:1:sloid:4441',
  mode: TransportMode.Tram,
  lineCode: '12',
}
const fromRow: ReturnTarget = { kind: ReturnTargetKind.Row, pairs: ['ojp:91014:D|R', 'ojp:91014:D|H'], stopId: belAir }
const notActivated: Launch = { activated: false, screen: board, startReturnTo: { kind: ReturnTargetKind.NearbyChoice } }
const activated: Launch = { activated: true, screen: board, startReturnTo: { kind: ReturnTargetKind.NearbyChoice } }

function entryAt(screen: Screen, depth: number): HistoryEntry {
  return { screen, depth }
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(() => {
  cleanup()
})

describe('the line screen in the history (data-model.md ScreenKind.Line, ReturnTargetKind.Row, research R13)', () => {
  it('reads a line entry from the nearby board or from a stop board, and the row it returns to', () => {
    expect(historyEntryOf(entryAt(tram14, 2))).toEqual(entryAt(tram14, 2))
    expect(historyEntryOf(entryAt(tram12AtPlainpalais, 3))).toEqual(entryAt(tram12AtPlainpalais, 3))
    expect(historyEntryOf(entryAt({ ...board, returnTo: fromRow }, 1))).toEqual(
      entryAt({ ...board, returnTo: fromRow }, 1),
    )
  })

  it('refuses a line entry without pairs or without stops, and a row target without pairs', () => {
    expect(historyEntryOf(entryAt({ ...tram14, pairs: [] }, 2))).toBeUndefined()
    expect(historyEntryOf({ screen: { ...tram14, mode: TransportMode.Unknown }, depth: 2 })).toBeUndefined()
    expect(historyEntryOf({ screen: { ...tram14, lineColour: 'purple' }, depth: 2 })).toBeUndefined()
    expect(historyEntryOf(entryAt({ ...tram14, stopIds: [] }, 2))).toBeUndefined()
    expect(historyEntryOf({ screen: { ...tram14, origin: { kind: LineOrigin.Stop } }, depth: 2 })).toBeUndefined()
    expect(
      historyEntryOf({
        screen: { ...board, returnTo: { kind: ReturnTargetKind.Row, pairs: [], stopId: belAir } },
        depth: 1,
      }),
    ).toBeUndefined()
  })

  it('pushes the line screen above its board, and back returns to the board and its row', async () => {
    const { result } = renderHook(() => useScreenHistory(notActivated))
    await act(() => {
      result.current.open(tram14, fromRow)
    })

    expect(window.history.state).toEqual(entryAt(tram14, 1))
    expect(result.current.arrival).toBe(ArrivalKind.Opened)

    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...board, returnTo: fromRow })
    })
    expect(result.current.arrival).toBe(ArrivalKind.Returned)
  })

  it('sits above a stop board the same way', async () => {
    window.history.replaceState(entryAt(plainpalais, 1), '')
    const { result } = renderHook(() => useScreenHistory(notActivated))
    const toRow: ReturnTarget = { kind: ReturnTargetKind.Row, pairs: ['ojp:91012:D|R'], stopId: 'ch:1:sloid:87907' }
    await act(() => {
      result.current.open(tram12AtPlainpalais, toRow)
    })
    await act(() => {
      result.current.back()
    })

    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...plainpalais, returnTo: toRow })
    })
  })

  it('reads a reloaded line entry as unreadable: a device not activated shows the nearby board', () => {
    window.history.replaceState(entryAt(tram14, 1), '')
    const { result } = renderHook(() => useScreenHistory(notActivated))

    expect(result.current.screen).toEqual(board)
    expect(window.history.state).toEqual(entryAt(board, 0))
  })

  it('reads a reloaded line entry as unreadable: an activated device takes the launch path, its board on top', () => {
    window.history.replaceState(entryAt(tram14, 2), '')
    const { result } = renderHook(() => useScreenHistory(activated))

    expect(result.current.screen).toEqual(board)
    expect(window.history.state).toEqual(entryAt(board, 1))
  })
})
