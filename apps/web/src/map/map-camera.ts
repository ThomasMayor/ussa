import type { GeoPoint } from '@nearby-departures/core'
import { isPoorAccuracy, type PositionFix } from '../position/position-source.ts'
import { leavesTheStillZone, type StillZone } from './follow-state.ts'
import type { NewPosition, RestOfTheGlide } from './marker-motion.ts'
import { metersPerPixelAt, type PanelSize } from './map-view-model.ts'

interface CameraMove {
  center: [number, number]
  zoom: number
}

export interface CameraMap {
  getCenter: () => { lat: number; lng: number }
  getZoom: () => number
  isMoving: () => boolean
  jumpTo: (move: CameraMove) => unknown
  easeTo: (move: CameraMove & { duration: number; easing?: (share: number) => number }) => unknown
}

export interface MapCameraOptions {
  map: CameraMap
  visible: () => PanelSize
  reducedMotion: () => boolean
  openedOn: PositionFix | undefined
}

export interface MapCamera {
  placeOn: (fix: PositionFix, zoom: number) => void
  returnTo: (fix: PositionFix, zoom: number) => void
  follow: (fix: PositionFix, position: NewPosition) => void
  centreOnTheMarker: (fix: PositionFix, drawn: GeoPoint, rest: RestOfTheGlide | undefined) => void
}

const returnMilliseconds = 300

export function createMapCamera({ map, visible, reducedMotion, openedOn }: MapCameraOptions): MapCamera {
  let centredOn = openedOn
  let wantedZoom: number | undefined
  let arrived = true

  function moveTo({ latitude, longitude }: GeoPoint): CameraMove {
    return { center: [longitude, latitude], zoom: wantedZoom ?? map.getZoom() }
  }

  function jump(point: GeoPoint): void {
    arrived = true
    map.jumpTo(moveTo(point))
  }

  function returnSmoothly(point: GeoPoint): void {
    if (reducedMotion()) {
      jump(point)
      return
    }

    arrived = false
    map.easeTo({ ...moveTo(point), duration: returnMilliseconds })
  }

  function moveWithTheMarker(point: GeoPoint, duration: number): void {
    arrived = false
    map.easeTo({
      ...moveTo(point),
      duration,
      easing: (share) => {
        arrived ||= share === 1

        return share
      },
    })
  }

  function stillZoneFor(fix: PositionFix): StillZone {
    const wasStopped = !arrived && !map.isMoving()
    const { lat, lng } = map.getCenter()
    const accuracyMeters = centredOn?.accuracyMeters ?? fix.accuracyMeters
    const centre = centredOn === undefined || wasStopped ? { latitude: lat, longitude: lng, accuracyMeters } : centredOn
    const zoom = wasStopped ? map.getZoom() : (wantedZoom ?? map.getZoom())

    return { centredOn: centre, visible: visible(), metersPerPixel: metersPerPixelAt(zoom, centre.latitude) }
  }

  return {
    placeOn(fix, zoom) {
      centredOn = fix
      wantedZoom = zoom
      jump(fix)
    },
    returnTo(fix, zoom) {
      centredOn = fix
      wantedZoom = zoom
      returnSmoothly(fix)
    },
    follow(fix, { glide, wasThere }) {
      const zone = stillZoneFor(fix)
      const becameGood = isPoorAccuracy(zone.centredOn) && !isPoorAccuracy(fix)

      if (!becameGood && !leavesTheStillZone(fix, zone)) {
        return
      }

      centredOn = fix

      if (glide !== undefined) {
        moveWithTheMarker(fix, glide.durationMilliseconds)
      } else if (wasThere) {
        returnSmoothly(fix)
      } else {
        jump(fix)
      }
    },
    centreOnTheMarker(fix, drawn, rest) {
      centredOn = fix
      jump(drawn)

      if (rest !== undefined) {
        moveWithTheMarker(rest.to, rest.milliseconds)
      }
    },
  }
}
