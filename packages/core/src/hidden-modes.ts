import type { Departure, Stop } from './api-schema.ts'
import {
  isKnownTransportMode,
  type KnownTransportMode,
  knownTransportModes,
  type TransportMode,
} from './transport-mode.ts'

export function isHiddenMode(mode: TransportMode, hiddenModes: readonly KnownTransportMode[]): boolean {
  return isKnownTransportMode(mode) && hiddenModes.includes(mode)
}

export function isServedOnlyByHiddenModes(
  stop: Pick<Stop, 'modes'>,
  hiddenModes: readonly KnownTransportMode[],
): boolean {
  return stop.modes.every((mode) => isHiddenMode(mode, hiddenModes))
}

export function hiddenModesOf(shownModes: readonly KnownTransportMode[]): KnownTransportMode[] {
  return knownTransportModes.filter((mode) => !shownModes.includes(mode))
}

export function isLastShownMode(shownModes: readonly KnownTransportMode[], mode: KnownTransportMode): boolean {
  return shownModes.length === 1 && shownModes.includes(mode)
}

export function toggledShownModes(
  shownModes: readonly KnownTransportMode[],
  mode: KnownTransportMode,
): KnownTransportMode[] {
  if (isLastShownMode(shownModes, mode)) {
    return [...shownModes]
  }

  const shown = shownModes.includes(mode)
  return knownTransportModes.filter((each) => (each === mode ? !shown : shownModes.includes(each)))
}

interface BoardWithModes {
  stops: readonly Pick<Stop, 'id' | 'modes'>[]
  departures: readonly Departure[]
}

export function withoutHiddenModes<Board extends BoardWithModes>(
  board: Board,
  hiddenModes: readonly KnownTransportMode[],
): Board {
  if (hiddenModes.length === 0) {
    return board
  }

  const stops = board.stops.filter((stop) => !isServedOnlyByHiddenModes(stop, hiddenModes))
  const keptStopIds = new Set(stops.map(({ id }) => id))
  return {
    ...board,
    stops,
    departures: board.departures.filter(
      (departure) => keptStopIds.has(departure.stopId) && !isHiddenMode(departure.mode, hiddenModes),
    ),
  }
}
