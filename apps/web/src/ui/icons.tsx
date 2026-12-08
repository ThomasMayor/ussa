import { type KnownTransportMode, TransportMode, never } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { StateIcon } from '../states/state-copy.ts'

interface IconProps {
  size: number
  className?: string | undefined
}

function solidModePath(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
      return 'M6 3h12a3 3 0 0 1 3 3v11a2 2 0 0 1-2 2v1.5a1.5 1.5 0 0 1-3 0V19H8v1.5a1.5 1.5 0 0 1-3 0V19a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3zM6 6v5.5h12V6zM6.5 14.5h2.2v2H6.5zM15.3 14.5h2.2v2h-2.2z'
    case TransportMode.Tram:
      return 'M8.5 1.5h7V3h-2.7v2H16a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h3.2V3H8.5zM7.5 8.5v5h9v-5zM10.8 16h2.4v1.6h-2.4zM7.2 21.2h2l-.9 1.8h-2zM14.8 21.2h2l.9 1.8h-2z'
    case TransportMode.Train:
      return 'M12 2c4 0 7 2.5 7 6v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8c0-3.5 3-6 7-6zM7.5 8.8c0-1.6 2-2.8 4.5-2.8s4.5 1.2 4.5 2.8V12h-9zM7.5 14.8H10v1.6H7.5zM14 14.8h2.5v1.6H14zM7.6 20.3h2L8.4 23h-2zM14.4 20.3h2l1.2 2.7h-2z'
    case TransportMode.Boat:
      return 'M2.5 14h19l-3 6h-13zM7.5 8H15l2.5 4.5h-10zM10 4h3v2.8h-3z'
    case TransportMode.CableTransport:
      return 'M2 5.2l20-3v1.6l-20 3zM11.2 5.4h1.6V9H16a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3h3.2zM7.5 12v3.6h9V12z'
    default:
      return never(mode)
  }
}

export function ModeIcon({ mode, size, className }: IconProps & { mode: KnownTransportMode }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={solidModePath(mode)} fill-rule="evenodd" />
    </svg>
  )
}

function OutlineIcon({ size, className, children }: IconProps & { children: ComponentChildren }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={2}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const aroundMePath = 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3'

function stateIconShape(icon: StateIcon) {
  switch (icon) {
    case StateIcon.Key:
      return (
        <>
          <circle cx={8} cy={15} r={3.5} />
          <path d="M10.5 12.5l8.5-8.5M15.5 7.5l2.5 2.5" />
        </>
      )
    case StateIcon.Pin:
      return (
        <>
          <path d="M12 21s6-5.5 6-10a6 6 0 0 0-12 0c0 4.5 6 10 6 10z" />
          <circle cx={12} cy={11} r={2} />
        </>
      )
    case StateIcon.PinOff:
      return <path d="M12 21s6-5.5 6-10a6 6 0 0 0-12 0c0 4.5 6 10 6 10zM4 4l16 16" />
    case StateIcon.AroundMe:
      return <path d={aroundMePath} />
    case StateIcon.AroundMeOff:
      return <path d={`${aroundMePath}M4 4l16 16`} />
    case StateIcon.Live:
      return (
        <>
          <circle cx={6} cy={18} r={1.6} fill="currentColor" />
          <path d="M6 11a7 7 0 0 1 7 7M6 5a13 13 0 0 1 13 13" />
        </>
      )
    case StateIcon.Clock:
      return (
        <>
          <circle cx={12} cy={12} r={8} />
          <path d="M12 8v4l3 2" />
        </>
      )
    case StateIcon.Offline:
      return (
        <path d="M3 3l18 18M5 12.5a10 10 0 0 1 3.5-2.4M19 12.5a10 10 0 0 0-5-2.8M8.5 16a5 5 0 0 1 7 0M12 19.5v.5" />
      )
    case StateIcon.Warn:
      return <path d="M12 4l9 16H3zM12 10v4M12 17v.5" />
    case StateIcon.Search:
      return (
        <>
          <circle cx={11} cy={11} r={6} />
          <path d="M20 20l-4.5-4.5" />
        </>
      )
    case StateIcon.Star:
      return <path d="M12 3.6L14.4 9.3L20.6 9.8L15.9 13.9L17.3 19.9L12 16.7L6.7 19.9L8.1 13.9L3.4 9.8L9.6 9.3z" />
    default:
      return never(icon)
  }
}

export function StateIconImage({ icon, size, className }: IconProps & { icon: StateIcon }) {
  return (
    <OutlineIcon size={size} className={className}>
      {stateIconShape(icon)}
    </OutlineIcon>
  )
}

export function LiveMark() {
  return (
    <OutlineIcon size={9} className="live-mark">
      {stateIconShape(StateIcon.Live)}
    </OutlineIcon>
  )
}

export function WalkIcon() {
  return (
    <OutlineIcon size={11} className="walk-icon">
      <circle cx={13} cy={4} r={2} />
      <path d="M11 21l2-6-3-3 2-4 3 3h3M10 12l-3 2M13 15l3 6" />
    </OutlineIcon>
  )
}

export function SearchIcon({ size }: IconProps) {
  return <OutlineIcon size={size}>{stateIconShape(StateIcon.Search)}</OutlineIcon>
}

export function SettingsIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx={16} cy={7} r={2} />
      <circle cx={8} cy={17} r={2} />
    </OutlineIcon>
  )
}

const starPath = 'M12 3.6L14.4 9.3L20.6 9.8L15.9 13.9L17.3 19.9L12 16.7L6.7 19.9L8.1 13.9L3.4 9.8L9.6 9.3z'

export function StarIcon({ size, filled }: IconProps & { filled: boolean }) {
  return (
    <OutlineIcon size={size}>
      {filled ? (
        <path d={starPath} fill="currentColor" />
      ) : (
        <path d="M11 5.5L13.1 10.6L18.6 11L14.4 14.6L15.7 20L11 17.1L6.3 20L7.6 14.6L3.4 11L8.9 10.6zM19 2.5v5M16.5 5h5" />
      )}
    </OutlineIcon>
  )
}

export function WarnIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M12 4l9 16H3zM12 10v4M12 17v.5" />
    </OutlineIcon>
  )
}

export function CheckIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M5 12l5 5 9-10" />
    </OutlineIcon>
  )
}

export enum StepMark {
  Done = 'Done',
  Current = 'Current',
  Pending = 'Pending',
}

function stepMarkPath(mark: StepMark): string {
  switch (mark) {
    case StepMark.Done:
      return 'M5 12l5 5 9-10'
    case StepMark.Current:
      return 'M5 12h.01M12 12h.01M19 12h.01'
    case StepMark.Pending:
      return 'M12 12h.01'
    default:
      return never(mark)
  }
}

export function StepIcon({ mark, size }: IconProps & { mark: StepMark }) {
  return (
    <OutlineIcon size={size} className="loading-step-icon">
      <path d={stepMarkPath(mark)} />
    </OutlineIcon>
  )
}

export function DestinationArrow() {
  return (
    <OutlineIcon size={12} className="destination-arrow">
      <path d="M4 12h15M14 7l5 5-5 5" />
    </OutlineIcon>
  )
}

export function FavouritesIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d={starPath} />
    </OutlineIcon>
  )
}

export function PinIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M12 21s6-5.5 6-10a6 6 0 0 0-12 0c0 4.5 6 10 6 10zM12 11h.01" />
    </OutlineIcon>
  )
}

export function PinAddIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M10.5 21s5.5-5 5.5-9.6a5.5 5.5 0 1 0-11 0c0 4.6 5.5 9.6 5.5 9.6zM10.5 11.4h.01M19 2.5v5M16.5 5h5" />
    </OutlineIcon>
  )
}

export function RenameIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
    </OutlineIcon>
  )
}

export function EyeOffIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4.5 9.5 6-.5.8-1.6 2.3-3.2 3.6M6.5 7.8C4.6 9.1 3.2 10.9 2.5 12c1 1.5 4.5 6 9.5 6 1.3 0 2.5-.3 3.6-.8M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </OutlineIcon>
  )
}

export function HomeIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M4 11l8-7 8 7M6 10v9h4v-5h4v5h4v-9" />
    </OutlineIcon>
  )
}

export function MoveIcon({ size, up }: IconProps & { up: boolean }) {
  return (
    <OutlineIcon size={size}>
      {up ? <path d="M12 19V5M6 11l6-6 6 6" /> : <path d="M12 5v14M6 13l6 6 6-6" />}
    </OutlineIcon>
  )
}

export function RemoveIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M6 6l12 12M18 6L6 18" />
    </OutlineIcon>
  )
}

export function UndoIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M4 9h10a5 5 0 0 1 0 10H9M4 9l4-4M4 9l4 4" />
    </OutlineIcon>
  )
}

export function BackIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M15 5l-7 7 7 7" />
    </OutlineIcon>
  )
}

export function ForwardIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M9 5l7 7-7 7" />
    </OutlineIcon>
  )
}

export function RefreshIcon({ size, className }: IconProps) {
  return (
    <OutlineIcon size={size} className={className}>
      <path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" />
    </OutlineIcon>
  )
}

export function PullIcon({ ready, size }: IconProps & { ready: boolean }) {
  return <OutlineIcon size={size}>{ready ? <path d="M5 12l5 5 9-10" /> : <path d="M6 9l6 6 6-6" />}</OutlineIcon>
}

export function ChevronIcon({ up, size }: IconProps & { up: boolean }) {
  return <OutlineIcon size={size}>{up ? <path d="M6 15l6-6 6 6" /> : <path d="M6 9l6 6 6-6" />}</OutlineIcon>
}

export function HelpIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 16.5v.5" />
    </OutlineIcon>
  )
}

export function InfoIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5v.5" />
    </OutlineIcon>
  )
}

export function ExternalIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </OutlineIcon>
  )
}

export function MapIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20" />
    </OutlineIcon>
  )
}

export function LocateIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d={aroundMePath} />
    </OutlineIcon>
  )
}

export function FollowingIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path fill="currentColor" d="M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 2v3M12 19v3M2 12h3M19 12h3" />
    </OutlineIcon>
  )
}

export function ScanIcon({ size }: IconProps) {
  return (
    <OutlineIcon size={size}>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8.5 8.5H11V11H8.5zM13 8.5h2.5V11H13zM8.5 13H11v2.5H8.5zM14.25 14.25h.01" />
    </OutlineIcon>
  )
}
