import type { GeoPoint } from '@nearby-departures/core'
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { h, render } from 'preact'
import { turnedHeadingOf } from './compass.ts'
import { accuracyCirclePixelsOf, type PanelSize, riderDotOf } from './map-view-model.ts'
import type { RiderOrigin } from './map-origin.ts'
import { MapMarkerKind } from './marker-kinds.ts'
import { createMarkerMotion, type NewPosition, type RestOfTheGlide } from './marker-motion.ts'
import { MarkerShape } from './marker-shapes.tsx'

const riderZIndex = 1000

export interface PlaceLayer {
  draw: (point: GeoPoint | undefined) => void
  remove: () => void
}

export function createPlaceLayer(map: MapLibreMap): PlaceLayer {
  let pin: Marker | undefined

  function remove(): void {
    if (pin !== undefined) {
      render(null, pin.getElement())
      pin.remove()
      pin = undefined
    }
  }

  return {
    draw(point) {
      if (point === undefined) {
        remove()
        return
      }

      const place: [number, number] = [point.longitude, point.latitude]

      if (pin === undefined) {
        pin = new Marker({ element: document.createElement('div') }).setLngLat(place).addTo(map)
        pin.getElement().style.zIndex = String(riderZIndex)
        render(h(MarkerShape, { marker: { kind: MapMarkerKind.Place, point } }), pin.getElement())
      } else {
        pin.setLngLat(place)
      }
    },
    remove,
  }
}

export interface RiderLayer {
  show: (rider: RiderOrigin | undefined) => NewPosition | undefined
  turn: (heading: number | undefined) => void
  redraw: () => void
  drawn: () => GeoPoint | undefined
  restOfTheGlide: () => RestOfTheGlide | undefined
  remove: () => void
}

interface RiderLook {
  heading: number | undefined
  lastKnown: boolean
  accuracyPixels: number | undefined
  accuracyWide: boolean
}

function isSameLook(one: RiderLook, other: RiderLook | undefined): boolean {
  return (
    one.heading === other?.heading &&
    one.lastKnown === other?.lastKnown &&
    one.accuracyPixels === other.accuracyPixels &&
    one.accuracyWide === other.accuracyWide
  )
}

export function createRiderLayer(map: MapLibreMap, panel: () => PanelSize, reducedMotion: () => boolean): RiderLayer {
  let shown: RiderOrigin | undefined
  let marker: Marker | undefined
  let look: RiderLook | undefined
  let turned: number | undefined

  const motion = createMarkerMotion({
    place: ({ latitude, longitude }) => {
      if (marker === undefined) {
        marker = new Marker({ element: document.createElement('div'), subpixelPositioning: true })
          .setLngLat([longitude, latitude])
          .addTo(map)
        marker.getElement().style.zIndex = String(riderZIndex)
      } else {
        marker.setLngLat([longitude, latitude])
      }
    },
    reducedMotion,
  })

  function remove(): void {
    motion.stop()

    if (marker !== undefined) {
      render(null, marker.getElement())
      marker.remove()
      marker = undefined
    }

    shown = undefined
    look = undefined
  }

  function redraw(): void {
    if (shown === undefined || marker === undefined) {
      return
    }

    const dot = riderDotOf(shown, turned)
    const accuracyPixels =
      dot.accuracyMeters === undefined
        ? undefined
        : accuracyCirclePixelsOf(dot.accuracyMeters, map.getZoom(), dot.point.latitude)
    const { width, height } = accuracyPixels === undefined ? { width: 0, height: 0 } : panel()
    const accuracyWide = accuracyPixels !== undefined && 2 * accuracyPixels > Math.min(width, height)
    const next = { heading: dot.heading, lastKnown: dot.lastKnown === true, accuracyPixels, accuracyWide }

    if (isSameLook(next, look)) {
      return
    }

    look = next
    render(
      h(MarkerShape, { marker: { kind: MapMarkerKind.Rider, ...dot }, accuracyPixels, accuracyWide }),
      marker.getElement(),
    )
  }

  return {
    show(rider) {
      if (rider === undefined) {
        remove()
        return undefined
      }

      shown = rider
      const position = motion.show(rider.fix)
      redraw()

      return position
    },
    turn(heading) {
      turned = heading === undefined ? undefined : turnedHeadingOf(turned, heading)
      redraw()
    },
    redraw,
    drawn: motion.drawn,
    restOfTheGlide: motion.restOfTheGlide,
    remove,
  }
}
