import type { KnownTransportMode } from '@nearby-departures/core'

export type ShownModesChange = (shownModes: readonly KnownTransportMode[]) => KnownTransportMode[]
