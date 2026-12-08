import { never } from './never.ts'
export enum TransportMode {
  Bus = 'Bus',
  Tram = 'Tram',
  Train = 'Train',
  Boat = 'Boat',
  CableTransport = 'CableTransport',
  Unknown = 'Unknown',
}

export type KnownTransportMode = Exclude<TransportMode, TransportMode.Unknown>

export function isKnownTransportMode(mode: TransportMode): mode is KnownTransportMode {
  switch (mode) {
    case TransportMode.Bus:
    case TransportMode.Tram:
    case TransportMode.Train:
    case TransportMode.Boat:
    case TransportMode.CableTransport:
      return true
    case TransportMode.Unknown:
      return false
    default:
      return never(mode)
  }
}

export const knownTransportModes: readonly KnownTransportMode[] =
  Object.values(TransportMode).filter(isKnownTransportMode)
