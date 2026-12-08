import type { KnownTransportMode } from '@nearby-departures/core'

export interface LineOpening {
  mode: KnownTransportMode
  lineCode: string
  lineColour: string | undefined
  pairs: readonly string[]
  stopIds: readonly string[]
  rowStopId: string
  title: string
  titleDestinationId: string
}
