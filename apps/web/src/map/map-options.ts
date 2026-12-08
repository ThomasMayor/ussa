import {
  type GeoPoint,
  mapCoveredArea,
  mapMinimumZoom,
  maximumMapTileZoom,
  minimumMapTileZoom,
} from '@nearby-departures/core'
import type { MapOptions, RequestParameters, StyleSpecification, VectorSourceSpecification } from 'maplibre-gl'
import * as z from 'zod/mini'
import type { TileId } from './map-load-state.ts'

export const mapSourceId = 'map'
export const mapTileSizePixels = 512

const mapPiecesPath = '/v1/map/'

export function mapSourceOf(origin: string): VectorSourceSpecification {
  return {
    type: 'vector',
    tiles: [`${origin}${mapPiecesPath}tiles/{z}/{x}/{y}`],
    minzoom: minimumMapTileZoom,
    maxzoom: maximumMapTileZoom,
    bounds: [mapCoveredArea.west, mapCoveredArea.south, mapCoveredArea.east, mapCoveredArea.north],
  }
}

export function mapRequestOf(url: string, origin: string, accessToken: string | undefined): RequestParameters {
  if (!url.startsWith(`${origin}${mapPiecesPath}`)) {
    return { url }
  }

  return accessToken === undefined
    ? { url, cache: 'no-store' }
    : { url, headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
}

export interface MapOptionsInput {
  container: HTMLElement
  style: StyleSpecification
  centre: GeoPoint
  zoom: number
  closestZoom: number
  origin: string
  accessToken: () => string | undefined
}

export function mapOptionsOf({
  container,
  style,
  centre,
  zoom,
  closestZoom,
  origin,
  accessToken,
}: MapOptionsInput): MapOptions {
  return {
    container,
    style,
    center: [centre.longitude, centre.latitude],
    zoom,
    bearing: 0,
    minZoom: mapMinimumZoom,
    maxZoom: closestZoom,
    maxPitch: 0,
    maxBounds: [
      [mapCoveredArea.west, mapCoveredArea.south],
      [mapCoveredArea.east, mapCoveredArea.north],
    ],
    renderWorldCopies: false,
    dragPan: true,
    touchZoomRotate: true,
    doubleClickZoom: true,
    cooperativeGestures: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    keyboard: false,
    hash: false,
    refreshExpiredTiles: false,
    attributionControl: false,
    maplibreLogo: false,
    transformRequest: (url) => mapRequestOf(url, origin, accessToken()),
  }
}

const failedTileSchema = z.object({
  tile: z.object({
    tileID: z.object({ canonical: z.object({ z: z.number(), x: z.number(), y: z.number() }) }),
  }),
})

export function tileOfEvent(event: unknown): TileId | undefined {
  const parsed = failedTileSchema.safeParse(event)

  if (!parsed.success) {
    return undefined
  }

  const { z: zoom, x, y } = parsed.data.tile.tileID.canonical

  return { z: zoom, x, y }
}
