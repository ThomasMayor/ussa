import type { GeoPoint } from '@nearby-departures/core'
import type { ObservedFix } from '../position/position-source.ts'
import { type Glide, glideOf, pointOfGlide } from './marker-glide.ts'

export interface MarkerFrames {
  now: () => number
  request: (draw: () => void) => number
  cancel: (frame: number) => void
}

export interface MarkerMotionOptions {
  place: (point: GeoPoint) => void
  reducedMotion: () => boolean
  frames?: MarkerFrames
}

export interface NewPosition {
  glide: Glide | undefined
  wasThere: boolean
}

export interface RestOfTheGlide {
  to: GeoPoint
  milliseconds: number
}

export interface MarkerMotion {
  show: (fix: ObservedFix) => NewPosition | undefined
  drawn: () => GeoPoint | undefined
  restOfTheGlide: () => RestOfTheGlide | undefined
  stop: () => void
}

const framesOfThePage: MarkerFrames = {
  now: () => performance.now(),
  request: (draw) => requestAnimationFrame(draw),
  cancel: (frame) => {
    cancelAnimationFrame(frame)
  },
}

function isSamePosition(one: ObservedFix, other: ObservedFix | undefined): boolean {
  return one.observedAt === other?.observedAt && one.latitude === other.latitude && one.longitude === other.longitude
}

export function createMarkerMotion({
  place,
  reducedMotion,
  frames = framesOfThePage,
}: MarkerMotionOptions): MarkerMotion {
  let shown: ObservedFix | undefined
  let drawn: GeoPoint | undefined
  let gliding: { glide: Glide; startedAt: number; frame: number } | undefined

  function draw(point: GeoPoint): void {
    drawn = point
    place(point)
  }

  function endTheGlide(): void {
    if (gliding !== undefined) {
      frames.cancel(gliding.frame)
      gliding = undefined
    }
  }

  function drawTheGlide(): void {
    if (gliding === undefined) {
      return
    }

    const { glide, startedAt } = gliding
    const elapsed = frames.now() - startedAt
    gliding =
      elapsed < glide.durationMilliseconds ? { glide, startedAt, frame: frames.request(drawTheGlide) } : undefined
    draw(pointOfGlide(glide, elapsed))
  }

  return {
    show(fix) {
      if (isSamePosition(fix, shown)) {
        return undefined
      }

      const glide =
        shown === undefined || drawn === undefined
          ? undefined
          : glideOf({ drawn, previous: shown, next: fix, reducedMotion: reducedMotion() })
      const wasThere = drawn?.latitude === fix.latitude && drawn.longitude === fix.longitude
      shown = fix
      endTheGlide()

      if (glide === undefined) {
        draw({ latitude: fix.latitude, longitude: fix.longitude })
      } else {
        gliding = { glide, startedAt: frames.now(), frame: frames.request(drawTheGlide) }
      }

      return { glide, wasThere }
    },
    drawn: () => drawn,
    restOfTheGlide() {
      if (gliding === undefined) {
        return undefined
      }

      const { glide, startedAt } = gliding

      return { to: glide.to, milliseconds: Math.max(0, startedAt + glide.durationMilliseconds - frames.now()) }
    },
    stop() {
      endTheGlide()
      shown = undefined
      drawn = undefined
    },
  }
}
