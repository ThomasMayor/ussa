import type { Departure } from './api-schema.ts'
import { effectiveAtMilliseconds, isDeparted, isInDepartureWindow } from './departure.ts'
import type { Reach } from './enums.ts'
import { compareLineCodes } from './line-code.ts'
import { isTooLate, judgedWalkingDistanceOf } from './reachability.ts'
import type { KnownTransportMode } from './transport-mode.ts'

export const nextDeparturesPerWayOut = 3

export interface WayOutStop {
  stopId: string
  nextDepartures: Departure[]
  lastDeparted?: Departure
  nextCountingAt?: number
}

export interface ReachableStop {
  id: string
  walkingDistanceMeters?: number
}

export interface WayOut {
  key: string
  pairs: string[]
  lineIds: string[]
  mode: KnownTransportMode
  lineCode: string
  lineColour?: string
  attachedStopId: string
  nextDepartures: Departure[]
  lastDeparted?: Departure
  nextCountingAt?: number
  otherStops: WayOutStop[]
}

interface StopDraft {
  stopId: string
  departures: Departure[]
}

export interface StopDepartures {
  upcoming: Departure[]
  lastDeparted: Departure | undefined
}

interface WayOutDraft {
  key: string
  mode: KnownTransportMode
  lineCode: string
  lineColour: string | undefined
  pairs: Set<string>
  stops: Map<string, StopDraft>
}

export function wayOutPairOf(departure: Departure): string {
  return `${departure.lineId}|${departure.directionId}`
}

function publicDestinationOf(departure: Departure): string {
  return JSON.stringify([departure.mode, departure.lineCode, departure.destinationId])
}

export function wayOutKeys(departures: readonly Departure[]): (departure: Departure) => string {
  const parents = new Map<string, string>()

  function rootOf(pair: string): string {
    let current = pair
    let parent = parents.get(current)
    while (parent !== undefined && parent !== current) {
      current = parent
      parent = parents.get(current)
    }

    return current
  }

  function merge(first: string, second: string): void {
    const firstRoot = rootOf(first)
    const secondRoot = rootOf(second)
    if (firstRoot < secondRoot) {
      parents.set(secondRoot, firstRoot)
    } else if (secondRoot < firstRoot) {
      parents.set(firstRoot, secondRoot)
    }
  }

  const firstPairByDestination = new Map<string, string>()
  for (const departure of departures) {
    const pair = wayOutPairOf(departure)
    if (!parents.has(pair)) {
      parents.set(pair, pair)
    }

    const destination = publicDestinationOf(departure)
    const firstPair = firstPairByDestination.get(destination)
    if (firstPair === undefined) {
      firstPairByDestination.set(destination, pair)
    } else {
      merge(firstPair, pair)
    }
  }

  return (departure) => rootOf(wayOutPairOf(departure))
}

function byEffectiveTime(first: Departure, second: Departure): number {
  return effectiveAtMilliseconds(first) - effectiveAtMilliseconds(second)
}

function moreRecentlyDeparted(current: Departure | undefined, candidate: Departure): Departure {
  if (current === undefined) {
    return candidate
  }

  const difference = effectiveAtMilliseconds(candidate) - effectiveAtMilliseconds(current)
  if (difference !== 0) {
    return difference > 0 ? candidate : current
  }

  return current.cancelled && !candidate.cancelled ? candidate : current
}

export function stopDeparturesAt(departuresAtStop: readonly Departure[], now: number): StopDepartures {
  const upcoming: Departure[] = []
  let lastDeparted: Departure | undefined

  for (const departure of departuresAtStop) {
    if (!isInDepartureWindow(departure, now)) {
      continue
    }

    if (isDeparted(departure, now)) {
      lastDeparted = moreRecentlyDeparted(lastDeparted, departure)
    } else {
      upcoming.push(departure)
    }
  }

  return { upcoming: upcoming.sort(byEffectiveTime), lastDeparted }
}

function wayOutStopOf(draft: StopDraft, walkingDistanceMeters: number | undefined, now: number): WayOutStop {
  const { upcoming, lastDeparted } = stopDeparturesAt(draft.departures, now)
  const firstCounting = upcoming.find(
    (departure) => !departure.cancelled && !isTooLate(departure, walkingDistanceMeters, now),
  )
  const nextDepartures = upcoming.slice(0, nextDeparturesPerWayOut)
  const shownDepartures =
    firstCounting === undefined || nextDepartures.includes(firstCounting)
      ? nextDepartures
      : [...nextDepartures, firstCounting]
  return {
    stopId: draft.stopId,
    nextDepartures: shownDepartures,
    ...(lastDeparted === undefined ? {} : { lastDeparted }),
    ...(firstCounting === undefined ? {} : { nextCountingAt: effectiveAtMilliseconds(firstCounting) }),
  }
}

function countingTimeOf(stop: WayOutStop): number {
  return stop.nextCountingAt ?? Number.POSITIVE_INFINITY
}

function attachedStopOf(stopsNearestFirst: readonly WayOutStop[]): WayOutStop | undefined {
  return stopsNearestFirst.reduce<WayOutStop | undefined>(
    (chosen, candidate) =>
      chosen === undefined || countingTimeOf(candidate) < countingTimeOf(chosen) ? candidate : chosen,
    undefined,
  )
}

function wayOutOf(
  draft: WayOutDraft,
  lineIds: ReadonlySet<string>,
  rankOf: (stopId: string) => number,
  walkingDistanceOf: (stopId: string) => number | undefined,
  now: number,
): WayOut | undefined {
  const stopsNearestFirst = [...draft.stops.values()]
    .map((stop) => wayOutStopOf(stop, walkingDistanceOf(stop.stopId), now))
    .sort((first, second) => rankOf(first.stopId) - rankOf(second.stopId) || first.stopId.localeCompare(second.stopId))
  const attached = attachedStopOf(stopsNearestFirst)
  if (attached === undefined) {
    return undefined
  }

  return {
    key: draft.key,
    pairs: [...draft.pairs].sort(),
    lineIds: [...lineIds].sort(),
    mode: draft.mode,
    lineCode: draft.lineCode,
    ...(draft.lineColour === undefined ? {} : { lineColour: draft.lineColour }),
    attachedStopId: attached.stopId,
    nextDepartures: attached.nextDepartures,
    ...(attached.lastDeparted === undefined ? {} : { lastDeparted: attached.lastDeparted }),
    ...(attached.nextCountingAt === undefined ? {} : { nextCountingAt: attached.nextCountingAt }),
    otherStops: stopsNearestFirst.filter((stop) => stop !== attached),
  }
}

export function groupWayOuts(
  departures: readonly Departure[],
  now: number,
  stopsNearestFirst: readonly ReachableStop[],
  reach: Reach,
): WayOut[] {
  const keyOf = wayOutKeys(departures)
  const ranks = new Map(stopsNearestFirst.map(({ id }, rank) => [id, rank]))
  const rankOf = (stopId: string): number => ranks.get(stopId) ?? stopsNearestFirst.length
  const walkingDistances = new Map(
    stopsNearestFirst.map(({ id, walkingDistanceMeters }) => [id, walkingDistanceMeters]),
  )
  const walkingDistanceOf = (stopId: string): number | undefined =>
    judgedWalkingDistanceOf(reach, walkingDistances.get(stopId))
  const drafts = new Map<string, WayOutDraft>()
  const lineIdsByKey = new Map<string, Set<string>>()
  for (const departure of departures) {
    const key = keyOf(departure)
    const lineIds = lineIdsByKey.get(key) ?? new Set<string>()
    lineIdsByKey.set(key, lineIds.add(departure.lineId))
    if (!isInDepartureWindow(departure, now)) {
      continue
    }

    const draft = drafts.get(key) ?? {
      key,
      mode: departure.mode,
      lineCode: departure.lineCode,
      lineColour: departure.lineColour,
      pairs: new Set<string>(),
      stops: new Map<string, StopDraft>(),
    }
    drafts.set(key, draft)
    draft.pairs.add(wayOutPairOf(departure))
    const stop = draft.stops.get(departure.stopId) ?? { stopId: departure.stopId, departures: [] }
    draft.stops.set(departure.stopId, stop)
    stop.departures.push(departure)
  }

  return [...drafts.values()].flatMap((draft) => {
    const wayOut = wayOutOf(draft, lineIdsByKey.get(draft.key) ?? new Set(), rankOf, walkingDistanceOf, now)
    return wayOut === undefined ? [] : [wayOut]
  })
}

function compareCountingTimes(first: number | undefined, second: number | undefined): number {
  if (first === second) {
    return 0
  }

  if (first === undefined) {
    return 1
  }

  if (second === undefined) {
    return -1
  }

  return first - second
}

export function sortWayOuts(wayOuts: readonly WayOut[]): WayOut[] {
  return [...wayOuts].sort(
    (first, second) =>
      compareCountingTimes(first.nextCountingAt, second.nextCountingAt) ||
      compareLineCodes(first.lineCode, second.lineCode) ||
      first.key.localeCompare(second.key),
  )
}

export interface StopGroup {
  stopId: string
  wayOuts: WayOut[]
}

function wayOutAt(wayOut: WayOut, stop: WayOutStop): WayOut {
  return {
    key: wayOut.key,
    pairs: wayOut.pairs,
    lineIds: wayOut.lineIds,
    mode: wayOut.mode,
    lineCode: wayOut.lineCode,
    ...(wayOut.lineColour === undefined ? {} : { lineColour: wayOut.lineColour }),
    attachedStopId: stop.stopId,
    nextDepartures: stop.nextDepartures,
    ...(stop.lastDeparted === undefined ? {} : { lastDeparted: stop.lastDeparted }),
    ...(stop.nextCountingAt === undefined ? {} : { nextCountingAt: stop.nextCountingAt }),
    otherStops: [],
  }
}

export function groupByStop(
  departures: readonly Departure[],
  now: number,
  stopsNearestFirst: readonly ReachableStop[],
  reach: Reach,
): StopGroup[] {
  const groups = new Map<string, WayOut[]>(stopsNearestFirst.map(({ id }) => [id, []]))
  for (const wayOut of groupWayOuts(departures, now, stopsNearestFirst, reach)) {
    const attached: WayOutStop = {
      stopId: wayOut.attachedStopId,
      nextDepartures: wayOut.nextDepartures,
      ...(wayOut.lastDeparted === undefined ? {} : { lastDeparted: wayOut.lastDeparted }),
      ...(wayOut.nextCountingAt === undefined ? {} : { nextCountingAt: wayOut.nextCountingAt }),
    }
    for (const stop of [attached, ...wayOut.otherStops]) {
      const group = groups.get(stop.stopId) ?? []
      group.push(wayOutAt(wayOut, stop))
      groups.set(stop.stopId, group)
    }
  }

  const listed = new Set(stopsNearestFirst.map(({ id }) => id))
  const unlisted = [...groups.keys()].filter((stopId) => !listed.has(stopId)).sort()
  return [...stopsNearestFirst.map(({ id }) => id), ...unlisted].map((stopId) => ({
    stopId,
    wayOuts: sortWayOuts(groups.get(stopId) ?? []),
  }))
}
