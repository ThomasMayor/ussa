import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type CompassPage,
  type CompassSupport,
  compassSupportOf,
  createCompass,
  headingOf,
  headingWindowMilliseconds,
  meanHeadingOf,
  turnedHeadingOf,
} from '../../src/map/compass.ts'

const absoluteOnly: CompassSupport = { absolute: true, compassHeading: false, needsPermission: false }

function fakePage(): CompassPage & { show: (visible: boolean) => void } {
  const events = new EventTarget()
  let visibilityState: DocumentVisibilityState = 'visible'

  return {
    get visibilityState() {
      return visibilityState
    },
    addEventListener: (type, listener) => {
      events.addEventListener(type, listener)
    },
    removeEventListener: (type, listener) => {
      events.removeEventListener(type, listener)
    },
    show: (visible) => {
      visibilityState = visible ? 'visible' : 'hidden'
      events.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

function orientation(type: string, values: Record<string, unknown>): void {
  window.dispatchEvent(Object.assign(new Event(type), values))
}

function started(support: CompassSupport, screenAngle = 0) {
  const heard: (number | undefined)[] = []
  const clock = { now: 0 }
  const page = fakePage()
  const compass = createCompass({
    target: window,
    page,
    support,
    screenAngle: () => screenAngle,
    now: () => clock.now,
    onHeading: (heading) => heard.push(heading),
  })
  compass.start()

  return { heard, clock, page, compass }
}

function pointsTo(heading: number | undefined, expected: number): boolean {
  return heading !== undefined && Math.cos(((heading - expected) * Math.PI) / 180) > 0.9999
}

afterEach(() => {
  vi.restoreAllMocks()
})

function orientationEventOf(prototype: object): () => undefined {
  const event = function orientationEvent(): undefined {
    return undefined
  }

  Object.defineProperty(event, 'prototype', { value: prototype })

  return event
}

describe('what the phone can tell of its heading (T058, edge case "No heading")', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(window, 'ondeviceorientationabsolute')
  })

  it('finds nothing in a browser without orientation events', () => {
    vi.stubGlobal('DeviceOrientationEvent', undefined)

    expect(compassSupportOf(window)).toEqual({ absolute: false, compassHeading: false, needsPermission: false })
  })

  it('finds the absolute orientation where the browser has its event', () => {
    vi.stubGlobal('DeviceOrientationEvent', orientationEventOf({}))
    Object.defineProperty(window, 'ondeviceorientationabsolute', { configurable: true, value: null })

    expect(compassSupportOf(window)).toEqual({ absolute: true, compassHeading: false, needsPermission: false })
  })

  it('finds a compass heading that needs a permission, which the app never asks for', () => {
    vi.stubGlobal(
      'DeviceOrientationEvent',
      Object.assign(orientationEventOf({ webkitCompassHeading: 0 }), {
        requestPermission: () => Promise.resolve('denied'),
      }),
    )

    expect(compassSupportOf(window)).toEqual({ absolute: false, compassHeading: true, needsPermission: true })
  })
})

describe('the heading of the phone (T058, FR-004, research R8)', () => {
  it('reads the heading from alpha, clockwise from north, for a phone held upright', () => {
    expect(headingOf(0, 0)).toBe(0)
    expect(headingOf(90, 0)).toBe(270)
    expect(headingOf(350, 0)).toBe(10)
    expect(headingOf(360, 0)).toBe(0)
  })

  it('adds the angle of the screen when the phone lies on its side', () => {
    expect(headingOf(0, 90)).toBe(90)
    expect(headingOf(90, 90)).toBe(0)
    expect(headingOf(10, 270)).toBe(260)
    expect(headingOf(0, -90)).toBe(270)
  })

  it('averages headings around the circle, so 359° and 1° give north, not south', () => {
    expect(pointsTo(meanHeadingOf([359, 1]), 0)).toBe(true)
    expect(pointsTo(meanHeadingOf([350, 10, 0]), 0)).toBe(true)
    expect(pointsTo(meanHeadingOf([80, 100]), 90)).toBe(true)
    expect(meanHeadingOf([])).toBeUndefined()
    expect(meanHeadingOf([200])).toBeCloseTo(200, 5)
  })

  it('gives the heading of an absolute orientation event', () => {
    const { heard, compass } = started(absoluteOnly)

    orientation('deviceorientationabsolute', { alpha: 90, absolute: true })

    expect(heard).toEqual([270])
    compass.stop()
  })

  it('smooths over the readings of the last 300 ms, and forgets the older ones', () => {
    const { heard, clock, compass } = started(absoluteOnly)

    orientation('deviceorientationabsolute', { alpha: 10, absolute: true })
    clock.now = 100
    orientation('deviceorientationabsolute', { alpha: 350, absolute: true })
    expect(pointsTo(heard.at(-1), 0)).toBe(true)

    clock.now = 100 + headingWindowMilliseconds
    orientation('deviceorientationabsolute', { alpha: 270, absolute: true })
    expect(pointsTo(heard.at(-1), 50)).toBe(true)

    clock.now = 101 + headingWindowMilliseconds
    orientation('deviceorientationabsolute', { alpha: 270, absolute: true })
    expect(pointsTo(heard.at(-1), 90)).toBe(true)
    compass.stop()
  })

  it('ignores an event that is not absolute or carries no alpha', () => {
    const { heard, compass } = started(absoluteOnly)

    orientation('deviceorientationabsolute', { alpha: null, absolute: true })
    orientation('deviceorientationabsolute', { alpha: 90, absolute: false })
    orientation('deviceorientation', { alpha: 90, absolute: true })

    expect(heard).toEqual([])
    compass.stop()
  })

  it('listens to nothing on a phone that gives neither an absolute orientation nor a compass heading', () => {
    const listening = vi.spyOn(window, 'addEventListener')
    const { heard, compass } = started({ absolute: false, compassHeading: false, needsPermission: false })

    orientation('deviceorientationabsolute', { alpha: 90, absolute: true })

    expect(listening).not.toHaveBeenCalled()
    expect(heard).toEqual([])
    compass.stop()
  })

  it('reads the compass heading where the phone gives it without asking, and never asks for a permission', () => {
    const asking = vi.fn()
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission: asking })
    const allowed = started({ absolute: false, compassHeading: true, needsPermission: false }, 90)

    orientation('deviceorientation', { webkitCompassHeading: 45 })
    expect(allowed.heard).toEqual([135])
    allowed.compass.stop()

    const listening = vi.spyOn(window, 'addEventListener')
    const gated = started({ absolute: false, compassHeading: true, needsPermission: true })
    orientation('deviceorientation', { webkitCompassHeading: 45 })

    expect(listening).not.toHaveBeenCalled()
    expect(gated.heard).toEqual([])
    expect(asking).not.toHaveBeenCalled()
    gated.compass.stop()
    vi.unstubAllGlobals()
  })

  it('removes its listeners when the map hides, and says that no heading is known any more', () => {
    const removing = vi.spyOn(window, 'removeEventListener')
    const { heard, compass } = started(absoluteOnly)
    orientation('deviceorientationabsolute', { alpha: 90, absolute: true })

    compass.stop()
    orientation('deviceorientationabsolute', { alpha: 180, absolute: true })

    expect(removing).toHaveBeenCalledWith('deviceorientationabsolute', expect.any(Function))
    expect(heard).toEqual([270, undefined])
  })

  it('stops listening while the page is hidden, and listens again when it comes back', () => {
    const { heard, page, compass } = started(absoluteOnly)
    orientation('deviceorientationabsolute', { alpha: 90, absolute: true })

    page.show(false)
    orientation('deviceorientationabsolute', { alpha: 45, absolute: true })
    expect(heard).toEqual([270, undefined])

    page.show(true)
    orientation('deviceorientationabsolute', { alpha: 180, absolute: true })
    expect(heard).toEqual([270, undefined, 180])

    compass.stop()
    page.show(false)
    page.show(true)
    orientation('deviceorientationabsolute', { alpha: 0, absolute: true })
    expect(heard).toEqual([270, undefined, 180, undefined])
  })

  it('tells whole degrees, and only when the heading changed, so the dot is not drawn again for nothing', () => {
    const { heard, clock, compass } = started(absoluteOnly)

    orientation('deviceorientationabsolute', { alpha: 90.2, absolute: true })
    clock.now = 2 * headingWindowMilliseconds
    orientation('deviceorientationabsolute', { alpha: 89.8, absolute: true })
    clock.now = 4 * headingWindowMilliseconds
    orientation('deviceorientationabsolute', { alpha: 88.6, absolute: true })
    clock.now = 6 * headingWindowMilliseconds
    orientation('deviceorientationabsolute', { alpha: 0.2, absolute: true })

    expect(heard).toEqual([270, 271, 0])
    compass.stop()
    expect(heard).toEqual([270, 271, 0, undefined])

    const quiet = started(absoluteOnly)
    quiet.compass.stop()
    expect(quiet.heard).toEqual([])
  })

  it('turns the triangle the short way round, through north as well', () => {
    expect(turnedHeadingOf(undefined, 359)).toBe(359)
    expect(turnedHeadingOf(359, 1)).toBe(361)
    expect(turnedHeadingOf(361, 350)).toBe(350)
    expect(turnedHeadingOf(1, 359)).toBe(-1)
    expect(turnedHeadingOf(-1, 90)).toBe(90)
    expect(turnedHeadingOf(720, 10)).toBe(730)
    expect(turnedHeadingOf(90, 270)).toBe(-90)
    expect(turnedHeadingOf(40, 40)).toBe(40)
  })

  it('does not listen when it starts on a hidden page', () => {
    const heard: (number | undefined)[] = []
    const page = fakePage()
    page.show(false)
    const compass = createCompass({
      target: window,
      page,
      support: absoluteOnly,
      screenAngle: () => 0,
      now: () => 0,
      onHeading: (heading) => heard.push(heading),
    })

    compass.start()
    orientation('deviceorientationabsolute', { alpha: 90, absolute: true })
    expect(heard).toEqual([])

    page.show(true)
    orientation('deviceorientationabsolute', { alpha: 90, absolute: true })
    expect(heard).toEqual([270])
    compass.stop()
  })
})
