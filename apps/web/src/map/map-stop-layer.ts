import type { KnownTransportMode, MapStop } from '@nearby-departures/core'
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { h, render } from 'preact'
import { mapMarkersOf, markerAt, markerKeysOf, type MarkerObstacle, type PlacedMarker } from './map-markers.ts'
import { holdTapsFor } from './map-room.ts'
import { metersPerPixelAt } from './map-view-model.ts'
import { MapMarkerKind, squarePixelsOf, type StopMarker } from './marker-kinds.ts'
import { MarkerShape } from './marker-shapes.tsx'

export interface StopLayerInputs {
  stops: readonly MapStop[]
  hiddenModes: readonly KnownTransportMode[]
  boardStopIds: readonly string[]
  emPixels: number
  obstacles: MarkerObstacle[]
}

export interface StopLayer {
  draw: (inputs: StopLayerInputs) => void
  tapped: (point: { x: number; y: number }) => void
  leaveTheStopClosed: () => void
  remove: () => void
}

export const markerOpeningMilliseconds = 300
export const doubleTapMilliseconds = 500

const closestZoomMargin = 0.01

export function createStopLayer(map: MapLibreMap, onOpenStop: (stop: MapStop) => void): StopLayer {
  const shownMarkers = new Map<string, { marker: Marker; shown: StopMarker }>()
  let inputs: StopLayerInputs = { stops: [], hiddenModes: [], boardStopIds: [], emPixels: 0, obstacles: [] }
  let stacked = new Set<string>()
  let opening: ReturnType<typeof setTimeout> | undefined
  let pressedKey: string | undefined

  function draw(): void {
    const zoom = map.getZoom()
    const centre = map.getCenter()
    const markers = mapMarkersOf(
      inputs.stops,
      inputs.hiddenModes,
      {
        metersPerPixel: metersPerPixelAt(zoom, centre.lat),
        emPixels: inputs.emPixels,
        closest: zoom >= map.getMaxZoom() - closestZoomMargin,
        centre: { latitude: centre.lat, longitude: centre.lng },
        boardStopIds: inputs.boardStopIds,
        stackedStopIds: stacked,
      },
      inputs.obstacles,
    )
    const keys = markerKeysOf(markers)
    const kept = new Set(keys)
    stacked = new Set(markers.flatMap(({ kind, stopId }) => (kind === MapMarkerKind.StackedStop ? [stopId] : [])))

    for (const [at, shown] of markers.entries()) {
      const key = keys[at] ?? ''
      const existing = shownMarkers.get(key)
      const marker = existing?.marker ?? new Marker({ element: document.createElement('div') })
      const offset = shown.kind === MapMarkerKind.Platform ? shown.offset : { x: 0, y: 0 }
      marker.setLngLat([shown.point.longitude, shown.point.latitude]).setOffset([offset.x, offset.y])
      marker.getElement().style.zIndex = String(at + 1)
      render(h(MarkerShape, { marker: shown, pressed: key === pressedKey }), marker.getElement())
      shownMarkers.set(key, { marker, shown })

      if (existing === undefined) {
        marker.addTo(map)
      }
    }

    for (const [key, { marker }] of shownMarkers) {
      if (!kept.has(key)) {
        render(null, marker.getElement())
        marker.remove()
        shownMarkers.delete(key)
      }
    }
  }

  function placed(): PlacedMarker<string>[] {
    const side = squarePixelsOf(inputs.emPixels)

    return [...shownMarkers].map(([key, { shown }]) => {
      const { x, y } = map.project([shown.point.longitude, shown.point.latitude])
      const offset = shown.kind === MapMarkerKind.Platform ? shown.offset : { x: 0, y: 0 }

      return {
        marker: key,
        x: x + offset.x,
        y: y + offset.y,
        widthPixels: shown.kind === MapMarkerKind.Platform ? shown.widthPixels : side,
        heightPixels: side,
      }
    })
  }

  function press(key: string | undefined): void {
    pressedKey = key
    draw()
  }

  function leaveTheStopClosed(): void {
    if (opening !== undefined) {
      clearTimeout(opening)
      opening = undefined
      press(undefined)
    }
  }

  return {
    draw(next) {
      inputs = next
      draw()
    },
    tapped(point) {
      if (opening !== undefined) {
        leaveTheStopClosed()
        return
      }

      const key = markerAt(point, placed())
      const stopId = key === undefined ? undefined : shownMarkers.get(key)?.shown.stopId
      const stop = inputs.stops.find(({ id }) => id === stopId)

      if (key === undefined || stop === undefined) {
        return
      }

      press(key)
      opening = setTimeout(() => {
        opening = undefined
        press(undefined)
        holdTapsFor(doubleTapMilliseconds - markerOpeningMilliseconds)
        onOpenStop(stop)
      }, markerOpeningMilliseconds)
    },
    leaveTheStopClosed,
    remove() {
      clearTimeout(opening)
      opening = undefined

      for (const { marker } of shownMarkers.values()) {
        render(null, marker.getElement())
      }

      shownMarkers.clear()
    },
  }
}
