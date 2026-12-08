import { departureIdentityOf, type WayOut, type WayOutStop } from '@nearby-departures/core'
import type { RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { MotionKind, playMotion } from './motion.ts'
import { ComponentMark, componentMarkSelector } from '../ui/dom-marks.ts'

export interface MotionFrame {
  at: number
  earliest: ReadonlySet<string>
}

const longestGapMilliseconds = 35_000

function shownStopsOf(wayOuts: readonly WayOut[]): WayOutStop[] {
  return wayOuts.flatMap((wayOut) => [
    {
      stopId: wayOut.attachedStopId,
      nextDepartures: wayOut.nextDepartures,
      ...(wayOut.lastDeparted === undefined ? {} : { lastDeparted: wayOut.lastDeparted }),
    },
    ...wayOut.otherStops,
  ])
}

export function earliestShownOf(wayOuts: readonly WayOut[]): Set<string> {
  return new Set(
    shownStopsOf(wayOuts).flatMap((stop) => {
      const earliest = stop.nextDepartures[0]

      return earliest === undefined ? [] : [departureIdentityOf(earliest)]
    }),
  )
}

export function departuresLeavingOf(
  previous: MotionFrame | undefined,
  wayOuts: readonly WayOut[],
  at: number,
  played: ReadonlySet<string>,
): string[] {
  if (previous === undefined || at - previous.at > longestGapMilliseconds) {
    return []
  }

  return shownStopsOf(wayOuts).flatMap((stop) => {
    const departed = stop.lastDeparted
    if (departed === undefined || departed.cancelled) {
      return []
    }

    const identity = departureIdentityOf(departed)

    return previous.earliest.has(identity) && !played.has(identity) ? [identity] : []
  })
}

function playLeaving(container: HTMLElement, leaving: ReadonlySet<string>): void {
  for (const mark of container.querySelectorAll<HTMLElement>(componentMarkSelector(ComponentMark.DepartedMark))) {
    if (!leaving.has(mark.dataset.departure ?? '')) {
      continue
    }

    playMotion(mark, MotionKind.Leave)
    const pill =
      mark
        .closest(componentMarkSelector(ComponentMark.WayOutTimes))
        ?.querySelector(componentMarkSelector(ComponentMark.NextDepartureTime)) ?? undefined
    if (pill !== undefined) {
      playMotion(pill, MotionKind.Arrive)
    }
  }
}

export function useDepartureMotion(container: RefObject<HTMLElement>, wayOuts: readonly WayOut[], now: number): void {
  const frameRef = useRef<MotionFrame | undefined>(undefined)
  const playedRef = useRef(new Set<string>())

  useLayoutEffect(() => {
    const leaving = new Set(departuresLeavingOf(frameRef.current, wayOuts, now, playedRef.current))
    frameRef.current = { at: now, earliest: earliestShownOf(wayOuts) }
    for (const identity of leaving) {
      playedRef.current.add(identity)
    }

    if (leaving.size > 0 && container.current !== null) {
      playLeaving(container.current, leaving)
    }
  })
}
