import { type Stop, TransportMode } from '@nearby-departures/core'

export function withUnlistedModes<Listed extends Pick<Stop, 'modes'>>(stop: Listed): Listed {
  return stop.modes.includes(TransportMode.Unknown) ? stop : { ...stop, modes: [...stop.modes, TransportMode.Unknown] }
}
