import type { KnownTransportMode, WayOut } from '@nearby-departures/core'

export type WayOutIdentity = Pick<
  WayOut,
  'key' | 'pairs' | 'lineIds' | 'attachedStopId' | 'mode' | 'lineCode' | 'otherStops'
>

export function wayOutIdentity(
  pair: string,
  attachedStopId: string,
  mode: KnownTransportMode,
  lineCode: string,
): WayOutIdentity {
  const [lineId = pair] = pair.split('|')

  return { key: pair, pairs: [pair], lineIds: [lineId], attachedStopId, mode, lineCode, otherStops: [] }
}
