import { BoardScreenState, type MapStop, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { t } from '../../src/i18n/t.ts'
import { FollowState } from '../../src/map/follow-state.ts'
import { createKeptMapView, MapPlacement, mapPlacementOf } from '../../src/map/map-chrome.ts'
import { MapLoadEvent } from '../../src/map/map-load-state.ts'
import { MapOriginKind } from '../../src/map/map-origin.ts'
import { mapPanelMotionMilliseconds } from '../../src/map/map-panel.tsx'
import { listSettleMilliseconds } from '../../src/map/map-room.ts'
import { MapStopsKind } from '../../src/map/map-stops-query.ts'
import { PositionContinuity } from '../../src/position/position-source.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { belAir, board, nearbyChrome, now, station, viewOf } from '../support/board-screen-fixtures.ts'
import { boardWith, canvas, control, fakeMap, panel, pass, shownBoard, told } from '../support/map-panel.tsx'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the map control (T059, FR-001, FR-021, design evaluation rules 5 and 43)', () => {
  it('is on the nearby board in every state but activation, and on no stop board', async () => {
    for (const screenState of Object.values(BoardScreenState)) {
      const rendered = await shownBoard(fakeMap({ shown: false }), { screenState })

      expect(control() !== null, screenState).toBe(screenState !== BoardScreenState.NotActivated)
      rendered.unmount()
    }

    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    expect(control()).toBeNull()
  })

  it('is hidden from screen readers and from the keyboard, and keeps the focus where it was', async () => {
    await shownBoard(fakeMap())
    const button = control()

    expect(button?.getAttribute('aria-hidden')).toBe('true')
    expect(button?.tabIndex).toBe(-1)
    expect(button === null ? true : fireEvent.mouseDown(button)).toBe(false)
  })

  it('shows the map on a tap when it is hidden, and hides it when it is shown', async () => {
    const hidden = fakeMap({ shown: false })
    const first = await shownBoard(hidden)
    expect(panel()).toBeNull()

    fireEvent.click(control() ?? document.body)
    expect(hidden.chrome.onShownChange).toHaveBeenCalledWith(true)
    first.unmount()

    const shown = fakeMap()
    await shownBoard(shown)
    fireEvent.click(control() ?? document.body)
    expect(shown.chrome.onShownChange).toHaveBeenCalledWith(false)
  })

  it('says in the notice when the choice could not be kept', async () => {
    const notice = () => document.querySelector('.board-notice-text')?.textContent ?? ''

    await shownBoard(fakeMap({ notKept: true }))
    expect(notice()).toContain(t('map.notKept.shown'))
    cleanup()

    await shownBoard(fakeMap({ shown: false, notKept: true }))
    expect(notice()).toContain(t('map.notKept.hidden'))
    cleanup()

    await shownBoard(fakeMap())
    expect(notice()).toBe('')
  })

  it('reads the place of the map from the address only for the owner’s trial, the header side otherwise', () => {
    expect(mapPlacementOf('')).toBe(MapPlacement.UnderHeader)
    expect(mapPlacementOf('?map=last')).toBe(MapPlacement.Last)
    expect(mapPlacementOf('?map=first&other=last')).toBe(MapPlacement.UnderHeader)
  })

  it('puts the map last in the column with that switch, the two blocks staying siblings', async () => {
    await shownBoard(fakeMap({ placement: MapPlacement.Last }))

    expect(document.querySelector('main')?.className).toBe('board board-with-map board-map-last')
    expect(panel()?.parentElement).toBe(screen.getByTestId('board-scroller').parentElement)
  })
})

describe('the map panel (T059, FR-003, FR-008, FR-021, rules 2, 6, 43, 45 and 48)', () => {
  it('reserves its room at the first paint, and downloads nothing before the board has appeared', async () => {
    const map = fakeMap()
    const rendered = renderAnnounced(
      boardWith(map.chrome, { screenState: BoardScreenState.Loading, board: undefined, fix: undefined }),
    )
    await pass(1000)

    expect(panel()).not.toBeNull()
    expect(screen.getByText(t('map.loading'))).toBeTruthy()
    expect(map.loads).not.toHaveBeenCalled()

    rendered.rerender(boardWith(map.chrome, { screenState: BoardScreenState.Locating, fix: undefined }))
    await pass(1000)
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(map.loads).not.toHaveBeenCalled()

    rendered.rerender(boardWith(map.chrome))
    await pass(0)
    expect(map.loads).toHaveBeenCalledTimes(1)
    expect(map.opened).toHaveLength(1)
  })

  it('downloads the map once a state card has appeared, as after a board', async () => {
    const map = fakeMap()
    await shownBoard(map, { screenState: BoardScreenState.NoStopNearby, board: { ...board, departures: [] } })

    expect(map.loads).toHaveBeenCalledTimes(1)
  })

  it('downloads nothing while the map is hidden', async () => {
    const map = fakeMap({ shown: false })
    await shownBoard(map)

    expect(map.loads).not.toHaveBeenCalled()
    expect(panel()).toBeNull()
  })

  it('opens the map in its own block, around the rider, with the board’s stops and the hidden modes', async () => {
    const map = fakeMap()
    await shownBoard(map)
    const [options] = map.opened

    expect(options?.container).toBe(canvas())
    expect(options?.inputs.origin).toEqual({
      kind: MapOriginKind.Rider,
      fix: { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12, observedAt: now },
    })
    expect(options?.inputs.boardStopIds).toEqual([belAir.id, station.id])
    expect(options?.inputs.hiddenModes).toEqual([])
    expect(options?.api).toBe(map.chrome.api)
    expect(options?.keptView).toBeUndefined()
  })

  it('waits for the first position rather than opening on Geneva, and opens on Geneva when none can be had', async () => {
    const looking = fakeMap()
    const first = await shownBoard(looking, { screenState: BoardScreenState.Offline, fix: undefined })
    expect(looking.opened[0]?.inputs.origin).toEqual({ kind: MapOriginKind.Looking })
    first.unmount()

    const denied = fakeMap()
    await shownBoard(denied, { screenState: BoardScreenState.LocationDenied, board: undefined, fix: undefined })
    expect(denied.opened[0]?.inputs.origin).toEqual({ kind: MapOriginKind.Nowhere })
    expect(document.querySelector('.map-return')).toBeNull()
  })

  it('tells the map when the position, the board’s stops or the hidden modes change, and not otherwise', async () => {
    const map = fakeMap()
    const rendered = await shownBoard(map)
    const update = map.views[0]?.update

    rendered.rerender(boardWith(map.chrome, { now: now + 15_000 }))
    await pass(0)
    expect(update).not.toHaveBeenCalled()

    rendered.rerender(boardWith(map.chrome, { fix: { latitude: 46.205, longitude: 6.144, accuracyMeters: 8 } }))
    await pass(0)
    expect(update).toHaveBeenCalledTimes(1)
    expect(update?.mock.calls[0]?.[0].origin).toEqual({
      kind: MapOriginKind.Rider,
      fix: { latitude: 46.205, longitude: 6.144, accuracyMeters: 8, observedAt: now },
    })
  })

  it('keeps its loading look until the first draw, then marks that draw once', async () => {
    const map = fakeMap()
    await shownBoard(map)
    expect(screen.getByText(t('map.loading'))).toBeTruthy()
    expect(document.querySelector('.map-return')).toBeNull()

    await told(map, MapLoadEvent.Drawn)

    expect(screen.queryByText(t('map.loading'))).toBeNull()
    expect(map.chrome.onDrawn).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.map-return')).not.toBeNull()
  })

  it('shows the attribution on the map from the first paint', async () => {
    await shownBoard(fakeMap())

    expect(panel()?.querySelector('.map-attribution')?.textContent).toBe(t('map.attribution'))
  })

  it('goes back to the opening view on "back to me"', async () => {
    const map = fakeMap()
    await shownBoard(map)
    await told(map, MapLoadEvent.Drawn)

    fireEvent.click(document.querySelector('.map-return') ?? document.body)

    expect(map.views[0]?.backToStart).toHaveBeenCalledTimes(1)
  })

  it('says to zoom in below street level, and says when the stops load or failed', async () => {
    const map = fakeMap()
    await shownBoard(map)
    await told(map, MapLoadEvent.Drawn)
    expect(document.querySelector('.map-chips')?.textContent).toBe('')

    await act(() => map.opened[0]?.onStops(MapStopsKind.Loading))
    expect(screen.getByText(t('map.stopsLoading'))).toBeTruthy()

    await act(() => map.opened[0]?.onStops(MapStopsKind.Failed))
    expect(screen.getByText(t('map.stopsUnavailable'))).toBeTruthy()

    await act(() => map.opened[0]?.onStops(MapStopsKind.Loaded))
    expect(document.querySelector('.map-chips')?.textContent).toBe('')

    await act(() => map.opened[0]?.onStreetLevel(false))
    expect(screen.getByText(t('map.zoomHint'))).toBeTruthy()
  })

  it('keeps the panel when pieces are missing: a chip, whose tap asks again', async () => {
    const map = fakeMap()
    await shownBoard(map)
    await told(map, MapLoadEvent.Drawn)
    await told(map, MapLoadEvent.Incomplete)
    const chip = screen.getByText(t('map.incomplete'), { exact: false })

    expect(panel()?.classList.contains('map-panel')).toBe(true)
    expect(document.querySelector('.map-strip')).toBeNull()
    fireEvent.click(chip)
    expect(map.views[0]?.retry).toHaveBeenCalledTimes(1)

    await told(map, MapLoadEvent.Complete)
    expect(screen.queryByText(t('map.incomplete'), { exact: false })).toBeNull()
  })

  it('opens the stop board of a tapped stop', async () => {
    const map = fakeMap()
    await shownBoard(map)
    const stop: MapStop = { ...belAir, modes: [TransportMode.Tram], platforms: [] }

    await act(() => map.opened[0]?.onOpenStop(stop))

    expect(map.chrome.onOpenStop).toHaveBeenCalledWith(stop)
  })

  it('remembers its view and its follow state in memory, and opens on them again at every return (006 FR-033)', async () => {
    const map = fakeMap()
    const first = await shownBoard(map)
    expect(map.opened[0]?.keptView).toBeUndefined()
    const view = { centre: { latitude: 46.21, longitude: 6.14 }, zoom: 16.4, follow: FollowState.Free }
    await act(() => map.opened[0]?.onView(view))
    expect(map.kept.view()).toEqual(view)
    first.unmount()

    for (const back of [fakeMap({ kept: map.kept }), fakeMap({ kept: map.kept })]) {
      const returned = await shownBoard(back)
      expect(back.opened[0]?.keptView).toEqual(view)
      returned.unmount()
    }
  })

  it('tells its view to the memory of the origin it now has', async () => {
    const map = fakeMap()
    const rendered = await shownBoard(map)
    const ofThePlace = createKeptMapView('a place')
    rendered.rerender(boardWith({ ...map.chrome, kept: ofThePlace }))
    await pass(0)
    const view = { centre: { latitude: 46.21, longitude: 6.14 }, zoom: 16.4, follow: undefined }

    await act(() => map.opened[0]?.onView(view))

    expect(ofThePlace.view()).toEqual(view)
    expect(map.kept.view()).toBeUndefined()
  })

  it('shows on "back to me" whether the map follows the rider, by a lamp and a filled target (006 FR-028)', async () => {
    const map = fakeMap()
    await shownBoard(map)
    await told(map, MapLoadEvent.Drawn)
    const lamp = () => document.querySelector('.map-return .map-return-lamp')
    const target = () => document.querySelector('.map-return path')

    await act(() => map.opened[0]?.onFollow(FollowState.Following))
    expect(lamp()).not.toBeNull()
    expect(target()?.getAttribute('fill')).toBe('currentColor')

    await act(() => map.opened[0]?.onFollow(FollowState.Free))
    expect(lamp()).toBeNull()
    expect(target()?.getAttribute('fill')).toBeNull()
    expect(document.querySelector('.map-return')?.textContent).toBe('')
  })

  it('says that the position is the last known one while it is, and not otherwise (006 FR-024, design rule 8)', async () => {
    const map = fakeMap()
    const rendered = await shownBoard(map, { continuity: PositionContinuity.LastKnown })
    expect(screen.queryByText(t('map.lastKnown'))).toBeNull()

    await told(map, MapLoadEvent.Drawn)
    expect(screen.getByText(t('map.lastKnown'))).toBeTruthy()
    expect(document.querySelector('.map-chip-last-known .map-last-known-ring')).not.toBeNull()

    rendered.rerender(boardWith(map.chrome, { continuity: PositionContinuity.Current }))
    await pass(0)
    expect(screen.queryByText(t('map.lastKnown'))).toBeNull()
  })

  it('is hidden from screen readers with everything on it, and nothing on it takes the focus', async () => {
    const map = fakeMap()
    await shownBoard(map)
    await told(map, MapLoadEvent.Drawn)
    await told(map, MapLoadEvent.Incomplete)

    expect(panel()?.getAttribute('aria-hidden')).toBe('true')
    for (const button of panel()?.querySelectorAll('button') ?? []) {
      expect(button.tabIndex).toBe(-1)
      expect(fireEvent.mouseDown(button)).toBe(false)
    }

    expect(panel()?.querySelectorAll('a, input, [tabindex="0"]')).toHaveLength(0)
  })

  it('never passes its touches to the list: it is beside it, and a pull on the map refreshes nothing', async () => {
    const map = fakeMap()
    const refresh = vi.fn()
    await shownBoard(map, { refresh })
    const scroller = screen.getByTestId('board-scroller')
    const shownPanel = panel() ?? document.body

    expect(scroller.contains(shownPanel)).toBe(false)
    fireEvent.touchStart(shownPanel, { touches: [{ clientX: 100, clientY: 100 }] })
    fireEvent.touchMove(shownPanel, { touches: [{ clientX: 100, clientY: 300 }] })
    fireEvent.touchEnd(shownPanel)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('removes the map when the rider hides it', async () => {
    const map = fakeMap()
    const rendered = await shownBoard(map)

    rendered.rerender(boardWith({ ...map.chrome, shown: false }))
    await pass(mapPanelMotionMilliseconds)

    expect(panel()).toBeNull()
    expect(map.views[0]?.remove).toHaveBeenCalledTimes(1)
  })

  it('opens and closes with one short motion, and with none under reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }))
    const map = fakeMap({ shown: false })
    const rendered = await shownBoard(map)

    rendered.rerender(boardWith({ ...map.chrome, shown: true }))
    await pass(0)
    expect(panel()?.className).toBe('map-panel map-panel-opening')
    await pass(mapPanelMotionMilliseconds)
    expect(panel()?.className).toBe('map-panel')

    rendered.rerender(boardWith({ ...map.chrome, shown: false }))
    await pass(0)
    expect(panel()?.className).toBe('map-panel map-panel-closing')
    await pass(mapPanelMotionMilliseconds)
    expect(panel()).toBeNull()

    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query }))
    rendered.rerender(boardWith({ ...map.chrome, shown: true }))
    await pass(0)
    expect(panel()?.className).toBe('map-panel')
  })

  it('ignores a tap on a row while the list moves and for 300 ms after, so no row opens by mistake', async () => {
    const map = fakeMap({ shown: false })
    const onOpenLine = vi.fn()
    const rendered = renderAnnounced(boardWith(map.chrome, {}, onOpenLine))
    const opener = () => screen.getAllByRole('button', { name: /tous les départs/ })[0] ?? document.body
    const taps = () => {
      fireEvent.click(opener())

      return onOpenLine.mock.calls.length
    }

    rendered.rerender(boardWith({ ...map.chrome, shown: true }, {}, onOpenLine))
    await pass(1)
    expect(taps()).toBe(0)
    await pass(mapPanelMotionMilliseconds - 1)
    expect(taps()).toBe(0)
    await pass(listSettleMilliseconds - 1)
    expect(taps()).toBe(0)
    await pass(1)
    expect(taps()).toBe(1)

    rendered.rerender(boardWith({ ...map.chrome, shown: false }, {}, onOpenLine))
    await pass(1)
    expect(taps()).toBe(1)
    await pass(mapPanelMotionMilliseconds - 1)
    expect(taps()).toBe(1)
    await pass(listSettleMilliseconds - 1)
    expect(taps()).toBe(1)
    await pass(1)
    expect(taps()).toBe(2)
  })

  it('holds the taps for 300 ms only when the map shows without a motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query }))
    const map = fakeMap({ shown: false })
    const onOpenLine = vi.fn()
    const rendered = renderAnnounced(boardWith(map.chrome, {}, onOpenLine))
    const opener = () => screen.getAllByRole('button', { name: /tous les départs/ })[0] ?? document.body

    rendered.rerender(boardWith({ ...map.chrome, shown: true }, {}, onOpenLine))
    await pass(listSettleMilliseconds - 1)
    fireEvent.click(opener())
    expect(onOpenLine).not.toHaveBeenCalled()

    await pass(1)
    fireEvent.click(opener())
    expect(onOpenLine).toHaveBeenCalledTimes(1)
  })

  it('takes every tap on a board that opens with its map already shown: nothing moved', async () => {
    const map = fakeMap()
    const onOpenLine = vi.fn()
    renderAnnounced(boardWith(map.chrome, {}, onOpenLine))
    await pass(0)

    fireEvent.click(screen.getAllByRole('button', { name: /tous les départs/ })[0] ?? document.body)

    expect(onOpenLine).toHaveBeenCalledTimes(1)
  })
})
