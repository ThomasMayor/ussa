import {
  type KnownTransportMode,
  LineTextColour,
  lineTextColourOf,
  TransportMode,
  never,
} from '@nearby-departures/core'
import { ModeIcon } from '../ui/icons.tsx'
import { modeLabel } from './mode-label.ts'

const wideCodeLength = 3
const longCodeLength = 4

function shapeClass(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
    case TransportMode.Boat:
      return 'line-badge-round'
    case TransportMode.Tram:
    case TransportMode.CableTransport:
      return 'line-badge-rounded'
    case TransportMode.Train:
      return 'line-badge-square'
    default:
      return never(mode)
  }
}

function modeColourClass(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
      return 'line-badge-mode-bus'
    case TransportMode.Tram:
      return 'line-badge-mode-tram'
    case TransportMode.Train:
      return 'line-badge-mode-train'
    case TransportMode.Boat:
      return 'line-badge-mode-boat'
    case TransportMode.CableTransport:
      return 'line-badge-mode-cable'
    default:
      return never(mode)
  }
}

export function modeBadgeClasses(mode: KnownTransportMode): string {
  return `${shapeClass(mode)} ${modeColourClass(mode)}`
}

function textColourClass(textColour: LineTextColour): string {
  switch (textColour) {
    case LineTextColour.Black:
      return 'line-badge-text-black'
    case LineTextColour.White:
      return 'line-badge-text-white'
    default:
      return never(textColour)
  }
}

function codeClass(lineCode: string): string {
  if (lineCode.length >= longCodeLength) {
    return 'line-code line-code-long'
  }

  return lineCode.length >= wideCodeLength ? 'line-code line-code-wide' : 'line-code'
}

interface LineBadgeProps {
  mode: KnownTransportMode
  lineCode: string
  lineColour?: string | undefined
}

export function LineBadge({ mode, lineCode, lineColour }: LineBadgeProps) {
  const colourClasses =
    lineColour === undefined
      ? [modeColourClass(mode)]
      : ['line-badge-coloured', textColourClass(lineTextColourOf(lineColour))]

  return (
    <span
      className={['line-badge', shapeClass(mode), ...colourClasses].join(' ')}
      style={lineColour === undefined ? undefined : { '--line-fill': lineColour }}
    >
      <ModeIcon mode={mode} size={17} className="line-badge-icon" />
      <span className="visually-hidden">{modeLabel(mode)} </span>
      <span className={codeClass(lineCode)}>{lineCode}</span>
    </span>
  )
}
