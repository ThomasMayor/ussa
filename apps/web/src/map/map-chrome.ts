import type { GeoPoint, MapStop } from '@nearby-departures/core'
import type { ApiClient } from '../api/api-client.ts'
import type { FollowedView } from './follow-state.ts'

export type MapApi = Pick<ApiClient, 'mapStops' | 'accessToken'>

export type MapViewModule = Pick<typeof import('./map-entry.ts'), 'MapBody' | 'openMapView'>

export const riderOriginKey = 'rider'

export enum MapPlacement {
  UnderHeader = 'UnderHeader',
  Last = 'Last',
}

export interface KeptMapView {
  originKey: string
  view: () => FollowedView | undefined
  keep: (view: FollowedView) => void
  forget: () => void
}

export function createKeptMapView(originKey: string): KeptMapView {
  let kept: FollowedView | undefined

  return {
    originKey,
    view: () => kept,
    keep(view) {
      kept = view
    },
    forget() {
      kept = undefined
    },
  }
}

export interface MapChrome {
  shown: boolean
  notKept: boolean
  onShownChange: (shown: boolean) => void
  onOpenStop: (stop: MapStop) => void
  onChoosePoint?: ((point: GeoPoint) => void) | undefined
  api: MapApi
  kept: KeptMapView
  onDrawn: () => void
  placement: MapPlacement
  loadView?: () => Promise<MapViewModule>
  canDraw?: () => boolean
}

const lastPlacementQuery = 'map'
const lastPlacementValue = 'last'

export function mapPlacementOf(search: string): MapPlacement {
  return new URLSearchParams(search).get(lastPlacementQuery) === lastPlacementValue
    ? MapPlacement.Last
    : MapPlacement.UnderHeader
}
