import type { Departure } from './api-schema.ts'
import { type ReachableStop, stopDeparturesAt, wayOutKeys, wayOutPairOf } from './board.ts'
import { deviationMinutes, effectiveAtMilliseconds, isDeparted, timeSource } from './departure.ts'
import type { Reach, TimeSource } from './enums.ts'
import { isTooLate, judgedWalkingDistanceOf } from './reachability.ts'
import type { KnownTransportMode } from './transport-mode.ts'

export interface DepartureStateFlags {
  timeSource: TimeSource
  deviationMinutes?: number
  cancelled: boolean
  departed: boolean
  tooLate: boolean
}

export interface LineDeparture {
  departure: Departure
  stopId: string
  state: DepartureStateFlags
}

export interface LineDepartures {
  wayOutKey: string
  lineCode: string
  mode: KnownTransportMode
  departures: LineDeparture[]
}

export interface LineBoard {
  stops: readonly ReachableStop[]
  departures: readonly Departure[]
}

function stateOf(departure: Departure, walkingDistanceMeters: number | undefined, now: number): DepartureStateFlags {
  const deviation = deviationMinutes(departure)
  const departed = isDeparted(departure, now)

  return {
    timeSource: timeSource(departure),
    ...(deviation === undefined ? {} : { deviationMinutes: deviation }),
    cancelled: departure.cancelled,
    departed,
    tooLate: !departed && isTooLate(departure, walkingDistanceMeters, now),
  }
}

function shownAtStop(departuresAtStop: readonly Departure[], now: number): Departure[] {
  const { upcoming, lastDeparted } = stopDeparturesAt(departuresAtStop, now)

  return lastDeparted === undefined ? upcoming : [lastDeparted, ...upcoming]
}

export function lineDeparturesOf(
  board: LineBoard,
  rowPairs: readonly string[],
  stopIds: readonly string[],
  now: number,
  reach: Reach,
): LineDepartures | undefined {
  const pairStillServed = rowPairs.find((pair) => board.departures.some((each) => wayOutPairOf(each) === pair))
  const departureOfTheRow = board.departures.find((departure) => wayOutPairOf(departure) === pairStillServed)

  if (departureOfTheRow === undefined) {
    return undefined
  }

  const keyOf = wayOutKeys(board.departures)
  const key = keyOf(departureOfTheRow)
  const departuresOfTheRow = board.departures.filter((departure) => keyOf(departure) === key)
  const departures = stopIds
    .flatMap((stopId) => {
      const stop = board.stops.find(({ id }) => id === stopId)
      const walkingDistanceMeters = judgedWalkingDistanceOf(reach, stop?.walkingDistanceMeters)
      const atStop = departuresOfTheRow.filter((departure) => departure.stopId === stopId)

      return shownAtStop(atStop, now).map((departure) => ({
        departure,
        stopId,
        state: stateOf(departure, walkingDistanceMeters, now),
      }))
    })
    .sort((earlier, later) => effectiveAtMilliseconds(earlier.departure) - effectiveAtMilliseconds(later.departure))

  return { wayOutKey: key, lineCode: departureOfTheRow.lineCode, mode: departureOfTheRow.mode, departures }
}
