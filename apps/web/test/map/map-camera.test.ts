import type { GeoPoint } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { type CameraMap, createMapCamera } from '../../src/map/map-camera.ts'
import type { Glide } from '../../src/map/marker-glide.ts'
import type { NewPosition } from '../../src/map/marker-motion.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { belAir, pointAt } from '../support/map.ts'

const visible = { width: 412, height: 366 }
const zoom = 16
const returnMilliseconds = 300

function fixAt(eastMeters: number, accuracyMeters = 12): PositionFix {
  return { ...pointAt(belAir, eastMeters, 0), accuracyMeters }
}

function centreOf({ latitude, longitude }: GeoPoint): [number, number] {
  return [longitude, latitude]
}

function glideTo(to: GeoPoint, durationMilliseconds: number): Glide {
  return { from: belAir, to, durationMilliseconds }
}

function arrivingBy(glide: Glide): NewPosition {
  return { glide, wasThere: false }
}

function cameraOver(
  {
    opened = true,
    openedAccuracy = 12,
    reducedMotion = false,
  }: { opened?: boolean; openedAccuracy?: number; reducedMotion?: boolean } = {},
  centre: GeoPoint = belAir,
) {
  const jumpTo = vi.fn<CameraMap['jumpTo']>()
  const easeTo = vi.fn<CameraMap['easeTo']>()
  const shown = { centre, zoom, moving: false }
  const map: CameraMap = {
    getCenter: () => ({ lat: shown.centre.latitude, lng: shown.centre.longitude }),
    getZoom: () => shown.zoom,
    isMoving: () => shown.moving,
    jumpTo,
    easeTo,
  }
  const camera = createMapCamera({
    map,
    visible: () => visible,
    reducedMotion: () => reducedMotion,
    openedOn: opened ? fixAt(0, openedAccuracy) : undefined,
  })

  function endTheMove(at: GeoPoint): void {
    easeTo.mock.calls.at(-1)?.[0].easing?.(1)
    shown.centre = at
    shown.moving = false
  }

  return { camera, jumpTo, easeTo, shown, endTheMove }
}

describe('the map that follows the rider (006 T069, FR-027, FR-029, SC-006, SC-007)', () => {
  it('goes to a position outside the still zone with the duration of the marker and a steady pace', () => {
    const { camera, jumpTo, easeTo } = cameraOver()
    camera.follow(fixAt(20), arrivingBy(glideTo(fixAt(20), 800)))

    expect(jumpTo).not.toHaveBeenCalled()
    expect(easeTo).toHaveBeenCalledTimes(1)
    const move = easeTo.mock.calls[0]?.[0]
    expect(move).toMatchObject({ center: centreOf(fixAt(20)), zoom, duration: 800 })
    expect([0, 0.25, 0.5, 1].map((share) => move?.easing?.(share))).toEqual([0, 0.25, 0.5, 1])
  })

  it('is placed directly when the marker is', () => {
    const { camera, jumpTo, easeTo } = cameraOver()
    camera.follow(fixAt(150), { glide: undefined, wasThere: false })

    expect(easeTo).not.toHaveBeenCalled()
    expect(jumpTo).toHaveBeenCalledExactlyOnceWith({ center: centreOf(fixAt(150)), zoom })
  })

  it('does not move for positions that scatter within their accuracy around the point it is centred on', () => {
    const { camera, jumpTo, easeTo } = cameraOver()
    for (const east of [8, -9, 11, -4, 10, -11]) {
      camera.follow(fixAt(east), arrivingBy(glideTo(fixAt(east), 1000)))
    }

    expect(jumpTo).not.toHaveBeenCalled()
    expect(easeTo).not.toHaveBeenCalled()
  })

  it('measures the still zone from the position it goes to, with the accuracy it had', () => {
    const { camera, easeTo, endTheMove } = cameraOver()
    camera.follow(fixAt(35, 30), arrivingBy(glideTo(fixAt(35), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)
    endTheMove(fixAt(35))

    camera.follow(fixAt(60), arrivingBy(glideTo(fixAt(60), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)

    camera.follow(fixAt(70), arrivingBy(glideTo(fixAt(70), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(2)
  })

  it('counts the accuracy of the position it opened on', () => {
    const { camera, easeTo } = cameraOver({ openedAccuracy: 30 })
    camera.follow(fixAt(28), arrivingBy(glideTo(fixAt(28), 1000)))
    expect(easeTo).not.toHaveBeenCalled()

    camera.follow(fixAt(32), arrivingBy(glideTo(fixAt(32), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)
  })

  it('measures it from the centre of a view given back', () => {
    const { camera, jumpTo } = cameraOver({ opened: false }, pointAt(belAir, 40, 0))

    camera.follow(fixAt(45), { glide: undefined, wasThere: false })
    expect(jumpTo).not.toHaveBeenCalled()
    camera.follow(fixAt(0), { glide: undefined, wasThere: false })
    expect(jumpTo).toHaveBeenCalledTimes(1)
  })
})

describe('the return control and the first position (FR-027, 003 FR-008)', () => {
  it('goes to the rider in 300 ms at the zoom asked', () => {
    const { camera, easeTo } = cameraOver()
    camera.returnTo(fixAt(0), 15)

    expect(easeTo).toHaveBeenCalledExactlyOnceWith({
      center: centreOf(fixAt(0)),
      zoom: 15,
      duration: returnMilliseconds,
    })
  })

  it('is there at once when the rider asked for less motion', () => {
    const { camera, jumpTo, easeTo } = cameraOver({ reducedMotion: true })
    camera.returnTo(fixAt(0), 15)

    expect(easeTo).not.toHaveBeenCalled()
    expect(jumpTo).toHaveBeenCalledExactlyOnceWith({ center: centreOf(fixAt(0)), zoom: 15 })
  })

  it('keeps the zoom it was going to when a position comes on the way', () => {
    const { camera, easeTo } = cameraOver()
    camera.returnTo(fixAt(0), 15)
    camera.follow(fixAt(30), arrivingBy(glideTo(fixAt(30), 1000)))

    expect(easeTo.mock.calls.at(-1)?.[0]).toMatchObject({ center: centreOf(fixAt(30)), zoom: 15 })
  })

  it('is placed on the first position at the opening zoom', () => {
    const { camera, jumpTo, easeTo } = cameraOver({ opened: false })
    camera.placeOn(fixAt(300), 15.2)
    camera.follow(fixAt(305), { glide: undefined, wasThere: false })

    expect(easeTo).not.toHaveBeenCalled()
    expect(jumpTo).toHaveBeenCalledExactlyOnceWith({ center: centreOf(fixAt(300)), zoom: 15.2 })
  })
})

describe('a change of size while the map follows (FR-029)', () => {
  it('centres on the marker as drawn, at rest', () => {
    const { camera, jumpTo, easeTo } = cameraOver()
    camera.centreOnTheMarker(fixAt(6), fixAt(6), undefined)

    expect(jumpTo).toHaveBeenCalledExactlyOnceWith({ center: centreOf(fixAt(6)), zoom })
    expect(easeTo).not.toHaveBeenCalled()
  })

  it('centres on the marker as drawn, then ends its movement with it', () => {
    const { camera, jumpTo, easeTo, endTheMove } = cameraOver()
    camera.centreOnTheMarker(fixAt(20), fixAt(14), { to: fixAt(20), milliseconds: 300 })

    expect(jumpTo).toHaveBeenCalledExactlyOnceWith({ center: centreOf(fixAt(14)), zoom })
    expect(easeTo.mock.calls[0]?.[0]).toMatchObject({ center: centreOf(fixAt(20)), duration: 300 })
    endTheMove(fixAt(20))

    camera.follow(fixAt(29), arrivingBy(glideTo(fixAt(29), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)
  })
})

describe('a touch that stops the map before it arrived (006 Review H, I1)', () => {
  it('measures the still zone from where the map stopped, and goes to the rider at the zoom it was going to', () => {
    const { camera, easeTo, shown } = cameraOver({}, pointAt(belAir, 150, 0))
    camera.returnTo(fixAt(0), 15)
    shown.centre = pointAt(belAir, 100, 0)

    camera.follow(fixAt(1), arrivingBy(glideTo(fixAt(1), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(2)
    expect(easeTo.mock.calls.at(-1)?.[0]).toMatchObject({ center: centreOf(fixAt(1)), zoom: 15, duration: 1000 })
  })

  it('keeps the accuracy of the position it was going to', () => {
    const { camera, easeTo, shown } = cameraOver()
    camera.follow(fixAt(40, 35), arrivingBy(glideTo(fixAt(40), 1000)))
    shown.centre = pointAt(belAir, 10, 0)

    camera.follow(fixAt(40), arrivingBy(glideTo(fixAt(40), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)
  })

  it('measures the middle third at the zoom the map really has', () => {
    const { camera, easeTo, shown } = cameraOver()
    shown.zoom = 18
    camera.returnTo(fixAt(0, 500), 14)

    camera.follow(fixAt(60, 500), arrivingBy(glideTo(fixAt(60), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(2)
  })

  it('still measures from the new target while a movement replaces another', () => {
    const { camera, easeTo, shown } = cameraOver()
    camera.follow(fixAt(20), arrivingBy(glideTo(fixAt(20), 1000)))
    shown.centre = pointAt(belAir, 5, 0)
    shown.moving = true

    camera.follow(fixAt(25), arrivingBy(glideTo(fixAt(25), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)
  })

  it('takes a movement that ended as arrived, though the edge of the map kept it away from the rider', () => {
    const { camera, easeTo, endTheMove } = cameraOver()
    camera.follow(fixAt(80), arrivingBy(glideTo(fixAt(80), 1000)))
    endTheMove(pointAt(belAir, 20, 0))

    camera.follow(fixAt(84), arrivingBy(glideTo(fixAt(84), 1000)))
    expect(easeTo).toHaveBeenCalledTimes(1)
  })
})

describe('a position that gets better (006 Review H, M1 and M2)', () => {
  it('brings the map to the first good position after a poor one, inside the still zone too, once', () => {
    const { camera, jumpTo, easeTo } = cameraOver({ openedAccuracy: 400 })
    camera.follow(fixAt(50), { glide: undefined, wasThere: false })
    expect(jumpTo).toHaveBeenCalledExactlyOnceWith({ center: centreOf(fixAt(50)), zoom })

    camera.follow(fixAt(55), arrivingBy(glideTo(fixAt(55), 1000)))
    expect(easeTo).not.toHaveBeenCalled()
  })

  it('does not go to a second poor position inside the still zone', () => {
    const { camera, jumpTo } = cameraOver({ openedAccuracy: 400 })
    camera.follow(fixAt(50, 300), { glide: undefined, wasThere: false })

    expect(jumpTo).not.toHaveBeenCalled()
  })

  it('goes in a short movement, not a jump, to a marker already there, and at once with less motion', () => {
    const moving = cameraOver()
    moving.camera.follow(fixAt(30), { glide: undefined, wasThere: true })
    expect(moving.jumpTo).not.toHaveBeenCalled()
    expect(moving.easeTo.mock.calls[0]?.[0]).toMatchObject({
      center: centreOf(fixAt(30)),
      duration: returnMilliseconds,
    })

    const still = cameraOver({ reducedMotion: true })
    still.camera.follow(fixAt(30), { glide: undefined, wasThere: true })
    expect(still.easeTo).not.toHaveBeenCalled()
    expect(still.jumpTo).toHaveBeenCalledTimes(1)
  })
})
