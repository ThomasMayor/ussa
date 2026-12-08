import { TransportMode } from '@nearby-departures/core'
import { act, cleanup, renderHook, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ArrivalKind,
  type HistoryEntry,
  historyEntryOf,
  type Launch,
  Overlay,
  type ReturnTarget,
  ReturnTargetKind,
  type Screen,
  ScreenKind,
  StartScreenWay,
  useScreenHistory,
} from '../../src/app/use-screen-history.ts'

const board: Screen = { kind: ScreenKind.Board }
const start: Screen = { kind: ScreenKind.Start }
const favourites: Screen = { kind: ScreenKind.Favourites }
const plainpalais: Screen = {
  kind: ScreenKind.Stop,
  stopId: 'ch:1:sloid:87907',
  stopName: 'Genève, Plainpalais',
  stopModes: [TransportMode.Tram],
  startWay: StartScreenWay.Back,
}
const nearbyChoice: ReturnTarget = { kind: ReturnTargetKind.NearbyChoice }
const plainpalaisChoice: ReturnTarget = { kind: ReturnTargetKind.Favourite, stopId: 'ch:1:sloid:87907' }
const nearbyLaunch: Launch = { activated: true, screen: board, startReturnTo: nearbyChoice }
const favouriteLaunch: Launch = { activated: true, screen: plainpalais, startReturnTo: plainpalaisChoice }

function entryAt(screen: Screen, depth: number, overlay?: Overlay): HistoryEntry {
  return overlay === undefined ? { screen, depth } : { screen, depth, overlay }
}

async function goBack(): Promise<void> {
  await act(() => {
    window.history.back()
  })
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(() => {
  cleanup()
})

describe('the start screen as the root of the history (FR-008c, data-model.md Launch, research R6)', () => {
  it('places Start at depth 0 beneath the launch board on a fresh launch of an activated device', async () => {
    const entries = window.history.length
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    expect(result.current.screen).toEqual(board)
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
    expect(window.history.state).toEqual(entryAt(board, 1))
    expect(window.history.length).toBe(entries + 1)

    await goBack()
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...start, returnTo: nearbyChoice })
    })
    expect(result.current.arrival).toBe(ArrivalKind.Returned)
    expect(window.history.state).toEqual(entryAt({ ...start, returnTo: nearbyChoice }, 0))
  })

  it("launches on the reopen favourite's board, Start beneath returning to that favourite", async () => {
    const { result } = renderHook(() => useScreenHistory(favouriteLaunch))

    expect(result.current.screen).toEqual(plainpalais)

    await goBack()
    await waitFor(() => {
      expect(result.current.screen).toEqual({ ...start, returnTo: plainpalaisChoice })
    })
  })

  it('places no Start on a device that is not activated: its single root holds the board (the activation card)', () => {
    const entries = window.history.length
    const { result } = renderHook(() => useScreenHistory({ ...nearbyLaunch, activated: false }))

    expect(result.current.screen).toEqual(board)
    expect(window.history.state).toEqual(entryAt(board, 0))
    expect(window.history.length).toBe(entries)
  })

  it('keeps the entry of a reload', () => {
    window.history.replaceState(entryAt(start, 0), '')
    window.history.pushState(entryAt(favourites, 1), '')
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    expect(result.current.screen).toEqual(favourites)
    expect(window.history.state).toEqual(entryAt(favourites, 1))
  })

  it('refuses Start anywhere but at depth 0, or at depth 1 with the menu open over it', () => {
    expect(historyEntryOf(entryAt(start, 1))).toBeUndefined()
    expect(historyEntryOf(entryAt(start, 2, Overlay.Menu))).toBeUndefined()
    expect(historyEntryOf(entryAt(start, 0, Overlay.Menu))).toBeUndefined()
    expect(historyEntryOf(entryAt(start, 0))).toEqual(entryAt(start, 0))
    expect(historyEntryOf(entryAt(start, 1, Overlay.Menu))).toEqual(entryAt(start, 1, Overlay.Menu))
  })

  it('reloads the menu open over Start as Start at depth 0, the menu closed, and back stays on Start (G13 E2E finding)', async () => {
    window.history.replaceState(entryAt({ ...start, returnTo: { kind: ReturnTargetKind.Menu } }, 0), '')
    window.history.pushState(entryAt({ ...start, returnTo: { kind: ReturnTargetKind.Menu } }, 1, Overlay.Menu), '')
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    expect(result.current.screen.kind).toBe(ScreenKind.Start)
    expect(result.current.overlay).toBeUndefined()
    expect(window.history.state).toEqual(entryAt({ ...start, returnTo: { kind: ReturnTargetKind.Menu } }, 0))

    await goBack()
    await waitFor(() => {
      expect(window.history.state).toEqual(entryAt({ ...start, returnTo: { kind: ReturnTargetKind.Menu } }, 0))
    })
    expect(result.current.screen.kind).toBe(ScreenKind.Start)
  })

  it('shows the menu over Start again when forward reaches its entry', async () => {
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))
    await goBack()
    await waitFor(() => {
      expect(result.current.screen.kind).toBe(ScreenKind.Start)
    })
    await act(() => {
      result.current.openMenu()
    })
    await goBack()
    await waitFor(() => {
      expect(result.current.overlay).toBeUndefined()
    })
    await act(() => {
      window.history.forward()
    })
    await waitFor(() => {
      expect(result.current.overlay).toBe(Overlay.Menu)
    })
    expect(result.current.screen.kind).toBe(ScreenKind.Start)
  })

  it('takes the fresh-launch path on an activated device whose root is not Start (a 001 or an activation entry)', () => {
    window.history.replaceState(entryAt(board, 0), '')
    const { result } = renderHook(() => useScreenHistory(favouriteLaunch))

    expect(result.current.screen).toEqual(plainpalais)
    expect(window.history.state).toEqual(entryAt(plainpalais, 1))
  })

  it('keeps the board root of a device that is not activated', () => {
    window.history.replaceState(entryAt(board, 0), '')
    const { result } = renderHook(() => useScreenHistory({ ...nearbyLaunch, activated: false }))

    expect(result.current.screen).toEqual(board)
  })

  it('treats a successful activation through the link (the entry cleared) as a fresh launch with Start beneath', () => {
    window.history.replaceState(null, '')
    renderHook(() => useScreenHistory(nearbyLaunch))

    expect(window.history.state).toEqual(entryAt(board, 1))
  })

  it('leads a 001 entry left beneath to Start, once', async () => {
    window.history.replaceState({ kind: ScreenKind.Search, query: 'pl' }, '')
    window.history.pushState(entryAt(favourites, 1), '')
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    await goBack()
    await waitFor(() => {
      expect(result.current.screen).toEqual(start)
    })
    expect(window.history.state).toEqual(entryAt(start, 0))
  })

  it('reopens Start from any depth without adding it, its heading taking the focus (a direct arrival)', async () => {
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))
    await act(() => {
      result.current.open({ kind: ScreenKind.Search, query: '' }, { kind: ReturnTargetKind.HeaderSearch })
    })
    await act(() => {
      result.current.open(plainpalais, { kind: ReturnTargetKind.Result, stopId: 'ch:1:sloid:87907' })
    })
    const entries = window.history.length

    await act(() => {
      result.current.openStart()
    })
    await waitFor(() => {
      expect(result.current.screen.kind).toBe(ScreenKind.Start)
    })

    expect(result.current.arrival).toBe(ArrivalKind.Opened)
    expect(window.history.length).toBe(entries)
    expect(historyEntryOf(window.history.state)?.depth).toBe(0)
  })

  it.each([
    ['depth 1', 0],
    ['depth 2 or more', 1],
  ])('reopens Start from the menu overlay entry at %s, arriving directly', async (_depth, opensBefore) => {
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))
    for (let opened = 0; opened < opensBefore; opened += 1) {
      await act(() => {
        result.current.open({ kind: ScreenKind.Search, query: '' }, { kind: ReturnTargetKind.HeaderSearch })
      })
    }

    await act(() => {
      result.current.openMenu()
    })
    await act(() => {
      result.current.openStart()
    })
    await waitFor(() => {
      expect(result.current.screen.kind).toBe(ScreenKind.Start)
    })

    expect(result.current.overlay).toBeUndefined()
    expect(result.current.arrival).toBe(ArrivalKind.Opened)
    expect(historyEntryOf(window.history.state)?.depth).toBe(0)
  })

  it('does nothing when Start is already shown', async () => {
    window.history.replaceState(entryAt(start, 0), '')
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    await act(() => {
      result.current.openStart()
    })

    expect(result.current.screen).toEqual(start)
    expect(result.current.arrival).toBe(ArrivalKind.Initial)
  })

  it("goes back to Start from any depth, arriving by the back rule, for a house that is a board's back", async () => {
    window.history.replaceState(entryAt({ ...start, returnTo: nearbyChoice }, 0), '')
    window.history.pushState(entryAt(board, 1), '')
    window.history.pushState(entryAt(board, 2), '')
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    await act(() => {
      result.current.backToStart()
      result.current.backToStart()
    })
    await waitFor(() => {
      expect(result.current.screen.kind).toBe(ScreenKind.Start)
    })

    expect(result.current.arrival).toBe(ArrivalKind.Returned)
    expect(historyEntryOf(window.history.state)?.depth).toBe(0)
  })

  it('sends one back only while a back is on its way, so a double tap goes back once', async () => {
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))
    await act(() => {
      result.current.open({ kind: ScreenKind.Search, query: '' }, { kind: ReturnTargetKind.HeaderSearch })
    })

    await act(() => {
      result.current.back()
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen.kind).toBe(ScreenKind.Board)
    })
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50)
      })
    })

    expect(result.current.screen.kind).toBe(ScreenKind.Board)
    expect(historyEntryOf(window.history.state)?.depth).toBe(1)
  })

  it('sends no second back while the first has not arrived, however late the second tap comes', async () => {
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))
    await act(() => {
      result.current.open({ kind: ScreenKind.Search, query: '' }, { kind: ReturnTargetKind.HeaderSearch })
    })
    const sentBack = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)

    try {
      await act(() => {
        result.current.back()
      })
      await act(() => {
        result.current.back()
      })

      expect(sentBack).toHaveBeenCalledTimes(1)
    } finally {
      sentBack.mockRestore()
    }
  })

  it('arrives back on Start, not directly, through the back control that is the direct way (the back rule)', async () => {
    const { result } = renderHook(() => useScreenHistory(favouriteLaunch))

    await act(() => {
      result.current.back()
    })
    await waitFor(() => {
      expect(result.current.screen.kind).toBe(ScreenKind.Start)
    })

    expect(result.current.arrival).toBe(ArrivalKind.Returned)
    expect(result.current.screen.returnTo).toEqual(plainpalaisChoice)
  })

  it('shows Start, rewritten as the root, for an unreadable entry reached by back', async () => {
    window.history.replaceState({ kind: 'Map', zoom: 3 }, '')
    window.history.pushState(entryAt(favourites, 1), '')
    const { result } = renderHook(() => useScreenHistory(nearbyLaunch))

    await goBack()
    await waitFor(() => {
      expect(result.current.screen).toEqual(start)
    })
    expect(window.history.state).toEqual(entryAt(start, 0))
  })
})
