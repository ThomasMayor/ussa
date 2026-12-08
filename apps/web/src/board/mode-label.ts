import { type KnownTransportMode, TransportMode, never } from '@nearby-departures/core'
import { conjunctionText, disjunctionText } from '../i18n/list.ts'
import { t } from '../i18n/t.ts'

export function modeLabel(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
      return t('mode.bus')
    case TransportMode.Tram:
      return t('mode.tram')
    case TransportMode.Train:
      return t('mode.train')
    case TransportMode.Boat:
      return t('mode.boat')
    case TransportMode.CableTransport:
      return t('mode.cableTransport')
    default:
      return never(mode)
  }
}

export function modesLabel(modes: readonly KnownTransportMode[]): string {
  return conjunctionText(modes.map(modeManyLabel))
}

export function modesOfLabel(modes: readonly KnownTransportMode[]): string {
  return disjunctionText(modes.map(modeOfLabel))
}

function modeManyLabel(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
      return t('mode.many.bus')
    case TransportMode.Tram:
      return t('mode.many.tram')
    case TransportMode.Train:
      return t('mode.many.train')
    case TransportMode.Boat:
      return t('mode.many.boat')
    case TransportMode.CableTransport:
      return t('mode.many.cableTransport')
    default:
      return never(mode)
  }
}

function modeOfLabel(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
      return t('mode.of.bus')
    case TransportMode.Tram:
      return t('mode.of.tram')
    case TransportMode.Train:
      return t('mode.of.train')
    case TransportMode.Boat:
      return t('mode.of.boat')
    case TransportMode.CableTransport:
      return t('mode.of.cableTransport')
    default:
      return never(mode)
  }
}
