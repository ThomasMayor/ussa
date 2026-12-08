import { distanceMeters, type GeoPoint } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { createMarkerMotion, type MarkerMotion } from '../../src/map/marker-motion.ts'
import type { ObservedFix } from '../../src/position/position-source.ts'
import { belAir, pointAt } from '../support/map.ts'

const firstObservedAt = 1_000_000

function fixAt(eastMeters: number, observedAfter: number): ObservedFix {
  return { ...pointAt(belAir, eastMeters, 0), accuracyMeters: 12, observedAt: firstObservedAt + observedAfter }
}

function pointOf({ latitude, longitude }: GeoPoint): GeoPoint {
  return { latitude, longitude }
}

interface Drawing {
  motion: MarkerMotion
  placed: GeoPoint[]
  waitingFrames: () => number
  drawAfter: (milliseconds: number) => void
  askForLessMotion: () => void
}

function drawing(): Drawing {
  const placed: GeoPoint[] = []
  const waiting = new Map<number, () => void>()
  let now = 5000
  let lastFrame = 0
  let reducedMotion = false
  const motion = createMarkerMotion({
    place: (point) => placed.push(point),
    reducedMotion: () => reducedMotion,
    frames: {
      now: () => now,
      request: (draw) => {
        lastFrame += 1
        waiting.set(lastFrame, draw)

        return lastFrame
      },
      cancel: (frame) => waiting.delete(frame),
    },
  })

  return {
    motion,
    placed,
    waitingFrames: () => waiting.size,
    drawAfter(milliseconds) {
      now += milliseconds
      const draws = [...waiting.values()]
      waiting.clear()
      for (const draw of draws) {
        draw()
      }
    },
    askForLessMotion() {
      reducedMotion = true
    },
  }
}

describe('the marker moved frame by frame (006 T067, FR-023 to FR-025, SC-007)', () => {
  it('places the first position directly, and asks for no frame', () => {
    const { motion, placed, waitingFrames } = drawing()

    expect(motion.drawn()).toBeUndefined()
    expect(motion.show(fixAt(0, 0))).toEqual({ glide: undefined, wasThere: false })
    expect(placed).toEqual([pointOf(fixAt(0, 0))])
    expect(motion.drawn()).toEqual(pointOf(fixAt(0, 0)))
    expect(waitingFrames()).toBe(0)
  })

  it('goes to the next position over its frames, ends on it, then asks for no more frame', () => {
    const { motion, placed, waitingFrames, drawAfter } = drawing()
    motion.show(fixAt(0, 0))

    expect(motion.show(fixAt(10, 1000))?.glide?.durationMilliseconds).toBe(1000)
    expect(placed).toHaveLength(1)
    drawAfter(250)
    expect(distanceMeters(belAir, motion.drawn() ?? belAir)).toBeCloseTo(2.5, 2)
    expect(waitingFrames()).toBe(1)

    drawAfter(740)
    expect(waitingFrames()).toBe(1)
    drawAfter(10)
    expect(motion.drawn()).toEqual(pointOf(fixAt(10, 1000)))
    expect(waitingFrames()).toBe(0)
    expect(motion.restOfTheGlide()).toBeUndefined()
  })

  it('does not start again for the position it already shows', () => {
    const { motion, placed, drawAfter } = drawing()
    motion.show(fixAt(0, 0))
    motion.show(fixAt(10, 1000))
    drawAfter(600)

    expect(motion.show(fixAt(10, 1000))).toBeUndefined()
    drawAfter(400)
    expect(placed.at(-1)).toEqual(pointOf(fixAt(10, 1000)))
  })

  it('says that the marker was already there when the same point comes again', () => {
    const { motion, waitingFrames } = drawing()
    motion.show(fixAt(0, 0))

    expect(motion.show(fixAt(0, 1000))).toEqual({ glide: undefined, wasThere: true })
    expect(waitingFrames()).toBe(0)
  })

  it('carries on from the point last drawn when a position comes during the movement, with one frame waiting', () => {
    const { motion, waitingFrames, drawAfter } = drawing()
    motion.show(fixAt(0, 0))
    motion.show(fixAt(10, 1000))
    drawAfter(500)
    const drawn = motion.drawn()

    const carriedOn = motion.show(fixAt(12, 1500))
    expect(carriedOn?.glide).toEqual({
      from: drawn,
      to: pointOf(fixAt(12, 1500)),
      durationMilliseconds: 500,
    })
    expect(motion.drawn()).toEqual(drawn)
    expect(waitingFrames()).toBe(1)
    drawAfter(500)
    expect(motion.drawn()).toEqual(pointOf(fixAt(12, 1500)))
  })

  it('is placed at once, in the middle of a movement too, when the rider has asked for less motion meanwhile', () => {
    const { motion, waitingFrames, drawAfter, askForLessMotion } = drawing()
    motion.show(fixAt(0, 0))
    motion.show(fixAt(10, 1000))
    drawAfter(500)
    askForLessMotion()

    expect(motion.show(fixAt(12, 2000))).toEqual({ glide: undefined, wasThere: false })
    expect(motion.drawn()).toEqual(pointOf(fixAt(12, 2000)))
    expect(waitingFrames()).toBe(0)
  })

  it('says where it goes and what is left of the movement', () => {
    const { motion, drawAfter } = drawing()
    motion.show(fixAt(0, 0))
    expect(motion.restOfTheGlide()).toBeUndefined()
    motion.show(fixAt(10, 1000))
    drawAfter(300)

    expect(motion.restOfTheGlide()).toEqual({ to: pointOf(fixAt(10, 1000)), milliseconds: 700 })
  })

  it('draws nothing more once stopped, and places the next position directly', () => {
    const { motion, placed, waitingFrames, drawAfter } = drawing()
    motion.show(fixAt(0, 0))
    motion.show(fixAt(10, 1000))
    motion.stop()

    expect(waitingFrames()).toBe(0)
    expect(motion.drawn()).toBeUndefined()
    drawAfter(500)
    expect(placed).toHaveLength(1)
    expect(motion.show(fixAt(11, 1500))).toEqual({ glide: undefined, wasThere: false })
  })

  it('takes its frames from the page', () => {
    const request = vi.fn(() => 7)
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', request)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const motion = createMarkerMotion({ place: () => undefined, reducedMotion: () => false })
    motion.show(fixAt(0, 0))
    motion.show(fixAt(10, 1000))
    motion.stop()
    vi.unstubAllGlobals()

    expect(request).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledExactlyOnceWith(7)
  })
})
