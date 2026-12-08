import {
  departureIdentityOf,
  type DepartedMark,
  DepartedMarkKind,
  type Departure,
  deviationMinutes,
  effectiveAtMilliseconds,
  type TimeDisplay,
  TimeDisplayKind,
  timeDisplayOf,
  TimeSource,
  timeSource,
  TransportMode,
  never,
} from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { t } from '../i18n/t.ts'
import { DestinationArrow, LiveMark } from '../ui/icons.tsx'
import { useFineNow } from './fine-clock.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'

export function platformLabel(departure: Departure | undefined): string | undefined {
  if (departure?.platform === undefined) {
    return undefined
  }

  return departure.mode === TransportMode.Train
    ? t('departure.track', { platform: departure.platform })
    : t('departure.platform', { platform: departure.platform })
}

export interface NotesReference {
  destinationId: string | undefined
  platform: string | undefined
}

export function notesReferenceOf(
  destinationOf: Departure | undefined,
  platformOf: Departure | undefined,
): NotesReference {
  return { destinationId: destinationOf?.destinationId, platform: platformOf?.platform }
}

export interface Differences {
  destination: boolean
  platform: boolean
}

export function differencesOf(departure: Departure, reference: NotesReference): Differences {
  return {
    destination: reference.destinationId !== undefined && departure.destinationId !== reference.destinationId,
    platform: departure.platform !== undefined && departure.platform !== reference.platform,
  }
}

export function spokenDifferences(departure: Departure, differences: Differences): string[] {
  const platform = differences.platform ? platformLabel(departure) : undefined

  return [
    ...(platform === undefined ? [] : [platform]),
    ...(differences.destination ? [t('departure.towardsSpoken', { destination: departure.destination })] : []),
  ]
}

export function withMinuteSigns(text: string): ComponentChildren {
  const sign = t('time.minuteSign')

  return text.split(sign).flatMap((part, index) =>
    index === 0
      ? [part]
      : [
          <span key={index} className="minute-sign">
            {sign}
          </span>,
          part,
        ],
  )
}

export function departedLabelOf(mark: DepartedMark): string {
  switch (mark.kind) {
    case DepartedMarkKind.Departed:
      return t('departure.departed')
    case DepartedMarkKind.Cancelled:
      return mark.clock
    default:
      return never(mark)
  }
}

export function timeLabelOf(display: TimeDisplay): string {
  switch (display.kind) {
    case TimeDisplayKind.Now:
      return t('time.nowShort')
    case TimeDisplayKind.Minutes:
      return t('time.minutes', { n: display.minutes })
    case TimeDisplayKind.Clock:
      return display.clock
    default:
      return never(display)
  }
}

function spokenTime(display: TimeDisplay): string {
  switch (display.kind) {
    case TimeDisplayKind.Now:
      return t('time.nowLabel')
    case TimeDisplayKind.Minutes:
      return display.minutes === 1 ? t('time.inMinute') : t('time.inMinutes', { n: display.minutes })
    case TimeDisplayKind.Clock:
      return t('time.atClock', { time: display.clock })
    default:
      return never(display)
  }
}

function displayClass(kind: TimeDisplayKind): string {
  switch (kind) {
    case TimeDisplayKind.Now:
      return 'departure-token-now'
    case TimeDisplayKind.Minutes:
      return 'departure-token-minutes'
    case TimeDisplayKind.Clock:
      return 'departure-token-clock'
    default:
      return never(kind)
  }
}

function spokenSource(source: TimeSource): string {
  switch (source) {
    case TimeSource.RealTime:
      return t('departure.realTime')
    case TimeSource.Timetabled:
      return t('departure.timetabled')
    default:
      return never(source)
  }
}

function shownDeviation(deviation: number): string {
  return deviation > 0 ? t('departure.late', { n: deviation }) : t('departure.early', { n: -deviation })
}

function spokenDeviation(deviation: number): string {
  if (deviation > 0) {
    return deviation === 1 ? t('departure.minuteLate') : t('departure.minutesLate', { n: deviation })
  }

  return deviation === -1 ? t('departure.minuteEarly') : t('departure.minutesEarly', { n: -deviation })
}

function Deviation({ deviation }: { deviation: number }) {
  return (
    <span
      className={
        deviation > 0
          ? 'departure-token-deviation departure-token-deviation-late'
          : 'departure-token-deviation departure-token-deviation-early'
      }
    >
      {shownDeviation(deviation)}
    </span>
  )
}

export function DifferenceMarks({ departure, differences }: { departure: Departure; differences: Differences }) {
  return (
    <>
      {differences.destination ? (
        <span className="departure-token-mark">
          <DestinationArrow />
        </span>
      ) : null}
      {differences.platform ? <span className="platform-tag">{departure.platform}</span> : null}
    </>
  )
}

function ShownValue({ display }: { display: TimeDisplay }) {
  switch (display.kind) {
    case TimeDisplayKind.Minutes:
      return (
        <>
          {display.minutes}
          <span className="minute-sign">{t('time.minuteSign')}</span>
        </>
      )
    case TimeDisplayKind.Now:
    case TimeDisplayKind.Clock:
      return <>{timeLabelOf(display)}</>
    default:
      return never(display)
  }
}

interface DepartureTokenProps {
  departure: Departure
  reference: NotesReference
  tooLate?: boolean
  next?: boolean
  now: number
}

export function DepartureToken({ departure, reference, tooLate = false, next = false, now }: DepartureTokenProps) {
  const effectiveAt = effectiveAtMilliseconds(departure)
  const display = timeDisplayOf(effectiveAt, useFineNow(now))
  const source = timeSource(departure)
  const isRealTime = source === TimeSource.RealTime
  const deviation = deviationMinutes(departure) ?? 0
  const differences = differencesOf(departure, reference)
  const className = [
    'departure-token',
    displayClass(display.kind),
    isRealTime ? 'departure-token-real' : 'departure-token-timetabled',
    departure.cancelled ? 'departure-token-cancelled' : '',
    tooLate ? 'departure-token-too-late' : '',
    next ? 'departure-token-next' : '',
  ]
    .filter((name) => name !== '')
    .join(' ')
  const spoken = [
    spokenTime(display),
    spokenSource(source),
    ...(deviation === 0 ? [] : [spokenDeviation(deviation)]),
    ...(departure.cancelled ? [t('departure.cancelled')] : []),
    ...(tooLate ? [t('departure.tooLate')] : []),
    ...(next ? [t('departure.next')] : []),
    ...spokenDifferences(departure, differences),
  ].join(', ')

  return (
    <span className={className} data-departure={departureIdentityOf(departure)}>
      <span className="departure-token-time" aria-hidden="true">
        <time
          dateTime={new Date(effectiveAt).toISOString()}
          {...(next ? componentMarkOf(ComponentMark.NextDepartureTime) : {})}
        >
          <ShownValue display={display} />
        </time>
        {departure.cancelled && deviation !== 0 ? <Deviation deviation={deviation} /> : null}
      </span>
      <span className="departure-token-sub" aria-hidden="true">
        {isRealTime && !departure.cancelled ? <LiveMark /> : null}
        {departure.cancelled ? (
          <span className="departure-token-cancelled-note">{t('departure.cancelledShort')}</span>
        ) : null}
        {!departure.cancelled && deviation !== 0 ? <Deviation deviation={deviation} /> : null}
        <DifferenceMarks departure={departure} differences={differences} />
      </span>
      <span className="visually-hidden">{spoken}</span>
    </span>
  )
}
