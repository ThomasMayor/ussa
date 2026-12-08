import * as z from 'zod/mini'

export interface CompassSupport {
  absolute: boolean
  compassHeading: boolean
  needsPermission: boolean
}

export interface CompassPage {
  readonly visibilityState: DocumentVisibilityState
  addEventListener: (type: 'visibilitychange', listener: () => void) => void
  removeEventListener: (type: 'visibilitychange', listener: () => void) => void
}

export interface CompassOptions {
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>
  page: CompassPage
  support: CompassSupport
  screenAngle: () => number
  now: () => number
  onHeading: (heading: number | undefined) => void
}

export interface Compass {
  start: () => void
  stop: () => void
}

export const headingWindowMilliseconds = 300

export function compassSupportOf(browser: Window & typeof globalThis): CompassSupport {
  const orientation = typeof browser.DeviceOrientationEvent === 'function' ? browser.DeviceOrientationEvent : undefined

  return {
    absolute: Reflect.has(browser, 'ondeviceorientationabsolute'),
    compassHeading: orientation !== undefined && Reflect.has(orientation.prototype, 'webkitCompassHeading'),
    needsPermission: orientation !== undefined && typeof Reflect.get(orientation, 'requestPermission') === 'function',
  }
}

const fullTurn = 360
const halfTurn = 180
const absoluteEvent = 'deviceorientationabsolute'
const relativeEvent = 'deviceorientation'
const absoluteReadingSchema = z.object({ absolute: z.literal(true), alpha: z.number() })
const compassReadingSchema = z.object({ webkitCompassHeading: z.number() })

function withinTurn(degrees: number): number {
  return ((degrees % fullTurn) + fullTurn) % fullTurn
}

export function headingOf(alpha: number, screenAngle: number): number {
  return withinTurn(fullTurn - alpha + screenAngle)
}

export function meanHeadingOf(headings: readonly number[]): number | undefined {
  if (headings.length === 0) {
    return undefined
  }

  const radians = headings.map((heading) => (heading * Math.PI) / 180)
  const east = radians.reduce((sum, angle) => sum + Math.sin(angle), 0)
  const north = radians.reduce((sum, angle) => sum + Math.cos(angle), 0)

  return withinTurn((Math.atan2(east, north) * 180) / Math.PI)
}

export function turnedHeadingOf(shown: number | undefined, heading: number): number {
  return shown === undefined ? heading : shown + withinTurn(heading - shown + halfTurn) - halfTurn
}

function eventNameOf(support: CompassSupport): typeof absoluteEvent | typeof relativeEvent | undefined {
  if (support.absolute) {
    return absoluteEvent
  }

  return support.compassHeading && !support.needsPermission ? relativeEvent : undefined
}

export function createCompass({ target, page, support, screenAngle, now, onHeading }: CompassOptions): Compass {
  const eventName = eventNameOf(support)
  let readings: { at: number; heading: number }[] = []
  let listening = false
  let started = false
  let told: number | undefined

  function tell(heading: number | undefined): void {
    if (heading !== told) {
      told = heading
      onHeading(heading)
    }
  }

  function read(heading: number): void {
    const at = now()
    readings = [...readings.filter((reading) => at - reading.at <= headingWindowMilliseconds), { at, heading }]
    const mean = meanHeadingOf(readings.map((reading) => reading.heading))
    tell(mean === undefined ? undefined : withinTurn(Math.round(mean)))
  }

  function onOrientation(event: Event): void {
    const absolute = absoluteReadingSchema.safeParse(event)
    const compass = compassReadingSchema.safeParse(event)

    if (support.absolute && absolute.success) {
      read(headingOf(absolute.data.alpha, screenAngle()))
    } else if (!support.absolute && compass.success) {
      read(withinTurn(compass.data.webkitCompassHeading + screenAngle()))
    }
  }

  function listen(): void {
    if (eventName === undefined || listening || page.visibilityState !== 'visible') {
      return
    }

    listening = true
    target.addEventListener(eventName, onOrientation)
  }

  function unlisten(): void {
    if (eventName === undefined || !listening) {
      return
    }

    listening = false
    readings = []
    target.removeEventListener(eventName, onOrientation)
    tell(undefined)
  }

  function onVisibility(): void {
    if (page.visibilityState === 'visible') {
      listen()
    } else {
      unlisten()
    }
  }

  return {
    start() {
      if (started) {
        return
      }

      started = true
      page.addEventListener('visibilitychange', onVisibility)
      listen()
    },
    stop() {
      if (!started) {
        return
      }

      started = false
      page.removeEventListener('visibilitychange', onVisibility)
      unlisten()
    },
  }
}
