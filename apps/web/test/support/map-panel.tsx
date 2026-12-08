import { act } from '@testing-library/preact'
import { type Mock, vi } from 'vitest'
import type { NearbyChrome } from '../../src/board/board-chrome.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { KeptMapView, MapChrome } from '../../src/map/map-chrome.ts'
import { createKeptMapView, MapPlacement, riderOriginKey } from '../../src/map/map-chrome.ts'
import { MapBody } from '../../src/map/map-body.tsx'
import type { MapLoadEvent } from '../../src/map/map-load-state.ts'
import type { MapView, MapViewOptions } from '../../src/map/map-view.ts'
import { ComponentMark, componentMarkSelector } from '../../src/ui/dom-marks.ts'
import { renderAnnounced } from './announced.tsx'
import { nearbyChrome, type ViewChanges, viewOf } from './board-screen-fixtures.ts'

type FakeView = { [Key in keyof MapView]: Mock<MapView[Key]> }

export interface FakeMap {
  chrome: MapChrome
  loads: Mock<() => Promise<unknown>>
  opened: MapViewOptions[]
  views: FakeView[]
  kept: KeptMapView
}

export function fakeMap({
  shown = true,
  draws = true,
  loads = () => Promise.resolve(),
  ...overrides
}: Partial<MapChrome> & { draws?: boolean; loads?: () => Promise<unknown> } = {}): FakeMap {
  const opened: MapViewOptions[] = []
  const views: FakeView[] = []
  const kept = createKeptMapView(riderOriginKey)
  const loading = vi.fn(loads)
  const chrome: MapChrome = {
    shown,
    notKept: false,
    onShownChange: vi.fn(),
    onOpenStop: vi.fn(),
    api: { mapStops: vi.fn(), accessToken: () => 'token' },
    kept,
    onDrawn: vi.fn(),
    placement: MapPlacement.UnderHeader,
    canDraw: () => draws,
    loadView: async () => {
      await loading()

      return {
        MapBody,
        openMapView: (options) => {
          const view: FakeView = { update: vi.fn(), backToStart: vi.fn(), retry: vi.fn(), remove: vi.fn() }
          opened.push(options)
          views.push(view)

          return view
        },
      }
    },
    ...overrides,
  }

  return { chrome, loads: loading, opened, views, kept }
}

export function pass(milliseconds: number): Promise<void> {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

export function boardWith(
  chrome: MapChrome,
  view: ViewChanges = {},
  onOpenLine = vi.fn(),
  nearby: Partial<NearbyChrome> = {},
) {
  return <BoardScreen chrome={{ ...nearbyChrome(), map: chrome, onOpenLine, ...nearby }} view={viewOf(view)} />
}

export async function shownBoard(map: FakeMap, view: ViewChanges = {}) {
  const rendered = renderAnnounced(boardWith(map.chrome, view))
  await pass(0)

  return rendered
}

export const control = () => document.querySelector<HTMLElement>(componentMarkSelector(ComponentMark.MapControl))
export const panel = () => document.querySelector<HTMLElement>(componentMarkSelector(ComponentMark.MapPanel))
export const canvas = () => document.querySelector<HTMLElement>(componentMarkSelector(ComponentMark.MapCanvas))
export const told = (map: FakeMap, event: MapLoadEvent) =>
  act(() => {
    map.opened[0]?.onLoad(event)
  })
