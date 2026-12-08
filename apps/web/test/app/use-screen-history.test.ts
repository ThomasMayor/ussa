import { TransportMode } from '@nearby-departures/core'
import { act, cleanup, renderHook, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ArrivalKind,
  type HistoryEntry,
  historyEntryOf,
  Overlay,
  type ReturnTarget,
  ReturnTargetKind,
  type Launch,
  type Screen,
  ScreenKind,
  StartScreenWay,
  useScreenHistory,
} from '../../src/app/use-screen-history.ts'

const board: Screen = { kind: ScreenKind.Board }
const mechanicsLaunch: Launch = {
  activated: false,
  screen: board,
  startReturnTo: { kind: ReturnTargetKind.NearbyChoice },
}
const settings: Screen = { kind: ScreenKind.Settings }
const emptySearch: Screen = { kind: ScreenKind.Search, query: '' }
const plainpalais: Screen = {
  kind: ScreenKind.Stop,
  stopId: 'ch:1:sloid:87907',
  stopName: 'Genève, Plainpalais',
  stopModes: [TransportMode.Bus, TransportMode.Tram],
  startWay: StartScreenWay.None,
}
const fromHeader: ReturnTarget = { kind: ReturnTargetKind.HeaderSearch }
const fromMenu: ReturnTarget = { kind: ReturnTargetKind.Menu }
const toPick: ReturnTarget = { kind: ReturnTargetKind.Result, stopId: 'ch:1:sloid:87907' }

function entryAt(screen: Screen, depth: number, overlay?: Overlay): HistoryEntry {
  return overlay === undefined ? { screen, depth } : { screen, depth, overlay }
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(() => {
  cleanup()
})

describe('history entries (data-model.md HistoryEntry.screen, .depth, .overlay)', () => {
  it('reads a valid entry', () => {
    expect(historyEntryOf(entryAt(plainpalais, 2))).toEqual(entryAt(plainpalais, 2))
    expect(historyEntryOf(entryAt(board, 1, Overlay.Menu))).toEqual(entryAt(board, 1, Overlay.Menu))
  })

  it('refuses a stop without modes, or with no mode', () => {
    expect(historyEntryOf({ screen: { ...plainpalais, stopModes: [] }, depth: 1 })).toBeUndefined()
    expect(
      historyEntryOf({ screen: { kind: ScreenKind.Stop, stopId: 'ch:1:sloid:87907', stopName: 'Genève' }, depth: 1 }),
    ).toBeUndefined()
  })

  it('refuses a negative, fractional or missing depth', () => {
    expect(historyEntryOf({ screen: board, depth: -1 })).toBeUndefined()
    expect(historyEntryOf({ screen: board, depth: 1.5 })).toBeUndefined()
    expect(historyEntryOf({ screen: board })).toBeUndefined()
  })

  it('refuses an overlay entry at depth 0, the root', () => {
    expect(historyEntryOf(entryAt(board, 0, Overlay.Menu))).toBeUndefined()
  })

  it("reads a saved place's board with its way to Start, and a board without them (003 G11)", () => {
    const maisonBoard: Screen = {
      kind: ScreenKind.Board,
      placeId: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
      startWay: StartScreenWay.OwnControl,
      returnTo: { kind: ReturnTargetKind.Place, placeId: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11' },
    }

    expect(historyEntryOf(entryAt(maisonBoard, 2))).toEqual(entryAt(maisonBoard, 2))
    expect(historyEntryOf(entryAt(board, 1))).toEqual(entryAt(board, 1))
  })

  it('refuses a board whose place id is no place id, or whose way to Start is unknown', () => {
    expect(historyEntryOf({ screen: { kind: ScreenKind.Board, placeId: 'Maison' }, depth: 1 })).toBeUndefined()
    expect(historyEntryOf({ screen: { kind: ScreenKind.Board, placeId: 'ch:1:sloid:7' }, depth: 1 })).toBeUndefined()
    expect(historyEntryOf({ screen: { kind: ScreenKind.Board, startWay: 'Sideways' }, depth: 1 })).toBeUndefined()
  })

  it("refuses 001's flat states, which take the fresh-launch path", () => {
    expect(historyEntryOf(board)).toBeUndefined()
    expect(historyEntryOf({ kind: ScreenKind.Search, query: 'pl' })).toBeUndefined()
  })
})

describe('useScreenHistory, its mechanics on a root board (owner decision of 2026-11-20: one history entry per screen)', () => {
  it('launches on the nearby board as the root entry (depth 0) when the entry is not readable', async () => {
    window.history.replaceState(board, '')
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))

    expect(result.current.screen).toEqual(board)
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
    await waitFor(() => {
      expect(window.history.state).toEqual(entryAt(board, 0))
    })
  })

  it('restores a valid entry after a reload, as a first arrival', () => {
    window.history.replaceState(entryAt({ ...plainpalais, returnTo: fromHeader }, 2), '')
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))

    expect(result.current.screen).toEqual({ ...plainpalais, returnTo: fromHeader })
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
  })

  it('opens a screen one level deeper, keeping on the entry below the control it returns to', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    const entries = window.history.length
    await act(() => {
      result.current.open(emptySearch, fromHeader)
    })

    expect(window.history.state).toEqual(entryAt(emptySearch, 1))
    expect(window.history.length).toBe(entries + 1)
    expect(result.current.arrival).toBe(ArrivalKind.Opened)

    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...board, returnTo: fromHeader })
    })
    expect(result.current.arrival).toBe(ArrivalKind.Returned)
    expect(window.history.state).toEqual(entryAt({ ...board, returnTo: fromHeader }, 0))
  })

  it('goes back through the stop board, the search with its text, then the board', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.open(emptySearch, fromHeader)
    })
    await act(() => {
      result.current.replace({ kind: ScreenKind.Search, query: 'plainp' })
    })
    await act(() => {
      result.current.open(plainpalais, toPick)
    })
    expect(window.history.state).toEqual(entryAt(plainpalais, 2))

    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual({ kind: ScreenKind.Search, query: 'plainp', returnTo: toPick })
    })
    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...board, returnTo: fromHeader })
    })
  })

  it('replaces the current entry, keeping its depth and its overlay', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.open(emptySearch, fromHeader)
    })
    await act(() => {
      result.current.openMenu()
    })
    const entries = window.history.length
    await act(() => {
      result.current.replace({ kind: ScreenKind.Search, query: 'pl' })
    })

    expect(window.history.length).toBe(entries)
    expect(window.history.state).toEqual(entryAt({ kind: ScreenKind.Search, query: 'pl' }, 2, Overlay.Menu))
    expect(result.current.overlay).toBe(Overlay.Menu)
    expect(result.current.arrival).toBe(ArrivalKind.Opened)
  })

  it('opens the menu as an overlay entry one level deeper, and back closes it on the same screen', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    const entries = window.history.length
    await act(() => {
      result.current.openMenu()
    })

    expect(result.current.overlay).toBe(Overlay.Menu)
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
    expect(window.history.length).toBe(entries + 1)
    expect(window.history.state).toEqual(entryAt({ ...board, returnTo: fromMenu }, 1, Overlay.Menu))

    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(result.current.overlay).toBeUndefined()
    })
    expect(result.current.screen).toEqual({ ...board, returnTo: fromMenu })
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
  })

  it('closes the menu through history, never twice', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.open(emptySearch, fromHeader)
    })
    await act(() => {
      result.current.openMenu()
    })
    await act(() => {
      result.current.closeMenu()
      result.current.closeMenu()
    })
    await waitFor(() => {
      expect(result.current.overlay).toBeUndefined()
    })

    expect(result.current.screen).toEqual({ ...emptySearch, returnTo: fromMenu })
    expect(window.history.state).toEqual(entryAt({ ...emptySearch, returnTo: fromMenu }, 1))
  })

  it('opens the scan as an overlay entry, the screen and where it returns to untouched, and back closes it (006)', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    let opened: boolean | undefined
    await act(() => {
      opened = result.current.openScan()
    })
    expect(opened).toBe(true)
    expect(result.current.overlay).toBe(Overlay.Scan)
    expect(window.history.state).toEqual(entryAt(board, 1, Overlay.Scan))

    await act(() => {
      opened = result.current.openScan()
      result.current.openMenu()
    })
    expect(opened).toBe(false)
    expect(result.current.overlay).toBe(Overlay.Scan)

    await act(() => {
      result.current.closeScan()
    })
    await waitFor(() => {
      expect(result.current.overlay).toBeUndefined()
    })
    expect(window.history.state).toEqual(entryAt(board, 0))
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
  })

  it('opens a menu screen in place of the overlay entry, at its depth, arriving opened', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.openMenu()
    })
    const entries = window.history.length
    await act(() => {
      result.current.openFromMenu(settings)
    })

    expect(window.history.length).toBe(entries)
    expect(window.history.state).toEqual(entryAt(settings, 1))
    expect(result.current.screen).toEqual(settings)
    expect(result.current.overlay).toBeUndefined()
    expect(result.current.arrival).toBe(ArrivalKind.Opened)

    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...board, returnTo: fromMenu })
    })
    expect(result.current.arrival).toBe(ArrivalKind.Returned)
  })

  it('opens no screen above the overlay entry, which only closes or picks', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.openMenu()
    })
    const entries = window.history.length
    await act(() => {
      result.current.open(emptySearch, fromHeader)
    })

    expect(window.history.length).toBe(entries)
    expect(result.current.overlay).toBe(Overlay.Menu)
    expect(result.current.screen).toEqual({ ...board, returnTo: fromMenu })
  })

  it('opens nothing from the menu once it is closed', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.openFromMenu(settings)
    })

    expect(result.current.screen).toEqual(board)
    expect(window.history.state).toEqual(entryAt(board, 0))
  })

  it('rewrites a reloaded overlay entry without the overlay, at the same depth, its screen shown with the menu closed', async () => {
    window.history.replaceState(entryAt({ ...board, returnTo: fromMenu }, 0), '')
    window.history.pushState(entryAt({ ...board, returnTo: fromMenu }, 1, Overlay.Menu), '')
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))

    expect(result.current.overlay).toBeUndefined()
    expect(result.current.screen).toEqual({ ...board, returnTo: fromMenu })
    await waitFor(() => {
      expect(window.history.state).toEqual(entryAt({ ...board, returnTo: fromMenu }, 1))
    })

    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(window.history.state).toEqual(entryAt({ ...board, returnTo: fromMenu }, 0))
    })
    expect(result.current.screen).toEqual({ ...board, returnTo: fromMenu })
    expect(result.current.overlay).toBeUndefined()
  })

  it('shows the nearby board for an unreadable entry reached by back, and rewrites it as the root', async () => {
    window.history.replaceState({ kind: 'Map', zoom: 3 }, '')
    window.history.pushState(entryAt(settings, 1), '')
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual(board)
    })

    expect(result.current.arrival).toBe(ArrivalKind.Returned)
    expect(window.history.state).toEqual(entryAt(board, 0))
  })

  it('ignores an open while a back is on its way (the traversal guard)', async () => {
    const { result } = renderHook(() => useScreenHistory(mechanicsLaunch))
    await act(() => {
      result.current.open(emptySearch, fromHeader)
    })
    await act(() => {
      result.current.back()
      result.current.open(plainpalais, toPick)
      result.current.openMenu()
    })
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...board, returnTo: fromHeader })
    })

    expect(result.current.overlay).toBeUndefined()
    expect(window.history.state).toEqual(entryAt({ ...board, returnTo: fromHeader }, 0))

    await act(() => {
      result.current.open(plainpalais, toPick)
    })
    expect(window.history.state).toEqual(entryAt(plainpalais, 1))
  })
})
