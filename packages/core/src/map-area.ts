import { type GeoPoint, degreesOf, earthRadiusMeters, radiansOf } from './geo.ts'

export interface MapBox {
  south: number
  west: number
  north: number
  east: number
}

export const mapCoveredArea: MapBox = { south: 45.75, west: 5.75, north: 47.85, east: 10.55 }

export function isInsideCoveredArea({ latitude, longitude }: GeoPoint): boolean {
  return (
    latitude >= mapCoveredArea.south &&
    latitude <= mapCoveredArea.north &&
    longitude >= mapCoveredArea.west &&
    longitude <= mapCoveredArea.east
  )
}

export const minimumMapTileZoom = 9
export const maximumMapTileZoom = 14
export const genevaCentre: GeoPoint = { latitude: 46.2044, longitude: 6.1432 }

export const mapStopsViewMeters = 1200
export const mapOpeningViewMeters = 600
export const mapClosestViewMeters = 150
export const mapMinimumZoom = 9
export const designerZoomOffset = 0.81

export const maximumMapStopsBox = { latitude: 0.06, longitude: 0.09 }
export const maximumMapStops = 500

const mapLibreTilePixels = 512
const webMercatorCircumferenceMeters = 2 * Math.PI * 6_378_137
const spanToleranceDegrees = 1e-9

function tileEdgeLatitude(zoom: number, y: number): number {
  return degreesOf(Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** zoom))))
}

function tileEdgeLongitude(zoom: number, x: number): number {
  return (x / 2 ** zoom) * 360 - 180
}

export function tileTouchesCoveredArea(zoom: number, x: number, y: number): boolean {
  if (!Number.isInteger(zoom) || zoom < minimumMapTileZoom || zoom > maximumMapTileZoom) {
    return false
  }

  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return false
  }

  return (
    tileEdgeLongitude(zoom, x) < mapCoveredArea.east &&
    tileEdgeLongitude(zoom, x + 1) > mapCoveredArea.west &&
    tileEdgeLatitude(zoom, y + 1) < mapCoveredArea.north &&
    tileEdgeLatitude(zoom, y) > mapCoveredArea.south
  )
}

export function boxAround({ latitude, longitude }: GeoPoint, meters: number): MapBox {
  const halfHeightDegrees = degreesOf(meters / earthRadiusMeters)
  const halfWidthDegrees = halfHeightDegrees / Math.cos(radiansOf(latitude))

  return {
    south: latitude - halfHeightDegrees,
    west: longitude - halfWidthDegrees,
    north: latitude + halfHeightDegrees,
    east: longitude + halfWidthDegrees,
  }
}

export function boxInCoveredArea({ south, west, north, east }: MapBox): MapBox {
  return {
    south: Math.max(south, mapCoveredArea.south),
    west: Math.max(west, mapCoveredArea.west),
    north: Math.min(north, mapCoveredArea.north),
    east: Math.min(east, mapCoveredArea.east),
  }
}

export function isMapStopsBoxAllowed({ south, west, north, east }: MapBox): boolean {
  return (
    south < north &&
    west < east &&
    north - south <= maximumMapStopsBox.latitude + spanToleranceDegrees &&
    east - west <= maximumMapStopsBox.longitude + spanToleranceDegrees &&
    isInsideCoveredArea({ latitude: south, longitude: west }) &&
    isInsideCoveredArea({ latitude: north, longitude: east })
  )
}

export function mapLibreZoomOfView(viewMeters: number, panelWidthPixels: number, latitude: number): number {
  const metersPerPixel = viewMeters / panelWidthPixels

  return Math.log2(
    (webMercatorCircumferenceMeters * Math.cos(radiansOf(latitude))) / (mapLibreTilePixels * metersPerPixel),
  )
}

export function mapLibreZoomOfDesignerZoom(designerZoom: number): number {
  return designerZoom - designerZoomOffset
}
