import type { GeoPoint } from '@nearby-departures/core'
import type { MarkerObstacle } from './map-markers.ts'
import { type MapOrigin, MapOriginKind } from './map-origin.ts'

const driftPixels = 10
const riderRingEms = 0.75
const pinHeadEms = 0.75
const pinHeadAboveEms = 1.22

export interface ObstacleInputs {
  origin: MapOrigin
  emPixels: number
}

export interface StopsObstacle {
  refresh: (inputs: ObstacleInputs) => void
  refreshIfItDrifted: (inputs: ObstacleInputs) => void
  now: (inputs: ObstacleInputs) => MarkerObstacle[]
}

function pointOf(origin: MapOrigin): GeoPoint | undefined {
  if (origin.kind === MapOriginKind.Rider) {
    return { latitude: origin.fix.latitude, longitude: origin.fix.longitude }
  }

  return origin.kind === MapOriginKind.Place ? origin.point : undefined
}

export function createStopsObstacle(pixelsBetween: (from: GeoPoint, to: GeoPoint) => number): StopsObstacle {
  let around: GeoPoint | undefined

  return {
    refresh({ origin }) {
      around = pointOf(origin)
    },
    refreshIfItDrifted({ origin }) {
      const point = pointOf(origin)

      if (point === undefined || around === undefined || pixelsBetween(around, point) >= driftPixels) {
        around = point
      }
    },
    now({ origin, emPixels }) {
      if (around === undefined) {
        return []
      }

      return origin.kind === MapOriginKind.Place
        ? [
            {
              point: around,
              radiusPixels: pinHeadEms * emPixels,
              offsetPixels: { x: 0, y: -pinHeadAboveEms * emPixels },
            },
          ]
        : [{ point: around, radiusPixels: riderRingEms * emPixels }]
    },
  }
}
