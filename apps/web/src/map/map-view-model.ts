import {
  type GeoPoint,
  genevaCentre,
  isMapStopsBoxAllowed,
  type MapBox,
  boxInCoveredArea,
  mapClosestViewMeters,
  mapLibreZoomOfView,
  mapMinimumZoom,
  mapOpeningViewMeters,
  mapStopsViewMeters,
  maximumMapTileZoom,
  never,
} from '@nearby-departures/core'
import { isPoorAccuracy, type PositionFix } from '../position/position-source.ts'
import { type MapOrigin, MapOriginKind, type RiderOrigin } from './map-origin.ts'

export interface PanelSize {
  width: number
  height: number
}

export interface MapOpening {
  centre: GeoPoint
  zoom: number
}

export interface RiderDot {
  point: GeoPoint
  heading?: number
  accuracyMeters?: number
  lastKnown?: true
}

const referencePanelPixels = 412
const zoomTolerance = 1e-9
const stopsGrid = { latitude: 0.005, longitude: 0.0075 }
const gridDecimals = 6

export function metersPerPixelAt(zoom: number, latitude: number): number {
  return 2 ** (mapLibreZoomOfView(1, 1, latitude) - zoom)
}

export function accuracyCirclePixelsOf(accuracyMeters: number, zoom: number, latitude: number): number {
  return accuracyMeters / metersPerPixelAt(zoom, latitude)
}

function zoomOfTheReferencePanel(viewMeters: number, latitude: number): number {
  return mapLibreZoomOfView(viewMeters, referencePanelPixels, latitude)
}

function pointOf({ latitude, longitude }: GeoPoint): GeoPoint {
  return { latitude, longitude }
}

function openingZoomAround(fix: PositionFix, panel: PanelSize): number {
  const opening = zoomOfTheReferencePanel(mapOpeningViewMeters, fix.latitude)

  if (!isPoorAccuracy(fix)) {
    return opening
  }

  const wholeCircle = mapLibreZoomOfView(2 * fix.accuracyMeters, Math.min(panel.width, panel.height), fix.latitude)

  return Math.max(mapMinimumZoom, Math.min(opening, wholeCircle))
}

export function mapOpeningOf(origin: MapOrigin, panel: PanelSize): MapOpening | undefined {
  switch (origin.kind) {
    case MapOriginKind.Place:
      return {
        centre: pointOf(origin.point),
        zoom: zoomOfTheReferencePanel(mapOpeningViewMeters, origin.point.latitude),
      }
    case MapOriginKind.Rider:
      return { centre: pointOf(origin.fix), zoom: openingZoomAround(origin.fix, panel) }
    case MapOriginKind.Nowhere:
      return {
        centre: genevaCentre,
        zoom: zoomOfTheReferencePanel(2 * mapOpeningViewMeters, genevaCentre.latitude),
      }
    case MapOriginKind.Looking:
      return undefined
    default:
      return never(origin)
  }
}

export function closestZoomOf(latitude: number): number {
  return zoomOfTheReferencePanel(mapClosestViewMeters, latitude)
}

export function tileZoomOf(zoom: number): number {
  return Math.min(maximumMapTileZoom, Math.floor(zoom + zoomTolerance))
}

export function showsStopsAt(zoom: number, latitude: number): boolean {
  return zoom >= zoomOfTheReferencePanel(mapStopsViewMeters, latitude) - zoomTolerance
}

function onGrid(value: number, cell: number, round: (cells: number) => number): number {
  return Number((round(Number((value / cell).toFixed(gridDecimals))) * cell).toFixed(gridDecimals))
}

export function stopsBoxOf(bounds: MapBox): MapBox | undefined {
  const box = boxInCoveredArea({
    south: onGrid(bounds.south, stopsGrid.latitude, Math.floor),
    west: onGrid(bounds.west, stopsGrid.longitude, Math.floor),
    north: onGrid(bounds.north, stopsGrid.latitude, Math.ceil),
    east: onGrid(bounds.east, stopsGrid.longitude, Math.ceil),
  })

  return isMapStopsBoxAllowed(box) ? box : undefined
}

export function riderDotOf({ fix, lastKnown }: RiderOrigin, heading: number | undefined): RiderDot {
  return {
    point: pointOf(fix),
    ...(heading === undefined || lastKnown === true ? {} : { heading }),
    ...(isPoorAccuracy(fix) ? { accuracyMeters: fix.accuracyMeters } : {}),
    ...(lastKnown === true ? { lastKnown } : {}),
  }
}
