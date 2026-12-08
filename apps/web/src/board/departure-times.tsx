import {
  departureIdentityOf,
  type Departure,
  DepartedMarkKind,
  departedMarkOf,
  effectiveAtMilliseconds,
  isTooLate,
  never,
  walkingMilliseconds,
  walkingMinutesShown,
  type WayOutStop,
} from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { WalkIcon } from '../ui/icons.tsx'
import {
  departedLabelOf,
  DepartureToken,
  DifferenceMarks,
  differencesOf,
  type NotesReference,
  spokenDifferences,
} from './departure-time.tsx'
import { useFineNow } from './fine-clock.tsx'
import { PlatformSign } from './platform-sign.tsx'
import { stopDisplayName } from './stop-name.ts'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'

interface DepartedMarkProps {
  departure: Departure
  reference: NotesReference
  now: number
}

export function DepartedMark({ departure, reference, now }: DepartedMarkProps) {
  const mark = departedMarkOf(effectiveAtMilliseconds(departure), departure.cancelled, useFineNow(now))
  const differences = differencesOf(departure, reference)
  const marks = <DifferenceMarks departure={departure} differences={differences} />

  switch (mark.kind) {
    case DepartedMarkKind.Departed:
      return (
        <span
          className="departed-mark"
          data-departure={departureIdentityOf(departure)}
          {...componentMarkOf(ComponentMark.DepartedMark)}
        >
          <span className="departure-token-time" aria-hidden="true">
            <span>{departedLabelOf(mark)}</span>
          </span>
          <span className="departure-token-sub" aria-hidden="true">
            {t('age.minutes', { n: mark.minutesAgo })}
            {marks}
          </span>
          <span className="visually-hidden">
            {[t('time.departedAgo', { n: mark.minutesAgo }), ...spokenDifferences(departure, differences)].join(', ')}
          </span>
        </span>
      )
    case DepartedMarkKind.Cancelled:
      return (
        <span
          className="departed-mark departed-mark-cancelled"
          data-departure={departureIdentityOf(departure)}
          {...componentMarkOf(ComponentMark.DepartedMark)}
        >
          <span className="departure-token-time" aria-hidden="true">
            <s>{departedLabelOf(mark)}</s>
          </span>
          <span className="departure-token-sub" aria-hidden="true">
            {t('departure.cancelledShort')}
            {marks}
          </span>
          <span className="visually-hidden">
            {[
              t('departure.departedCancelled', { time: mark.clock }),
              ...spokenDifferences(departure, differences),
            ].join(', ')}
          </span>
        </span>
      )
    default:
      return never(mark)
  }
}

export function leadingDepartureOf(
  stop: WayOutStop,
  walkingDistanceMeters: number | undefined,
  now: number,
): Departure | undefined {
  return (
    stop.nextDepartures.find(
      (departure) => !departure.cancelled && !isTooLate(departure, walkingDistanceMeters, now),
    ) ??
    stop.nextDepartures.find((departure) => !departure.cancelled) ??
    stop.nextDepartures[0] ??
    stop.lastDeparted
  )
}

export interface StopInfo {
  name: string
  walkingDistanceMeters?: number
}

interface StopMetaProps {
  stop: StopInfo | undefined
  leading: Departure | undefined
  withStopName: boolean
  lead?: ComponentChildren
  children?: ComponentChildren
}

export function StopMeta({ stop, leading, withStopName, lead, children }: StopMetaProps) {
  return (
    <span className="way-out-meta">
      {lead}
      {stop === undefined || !withStopName ? null : <span className="way-out-stop">{stopDisplayName(stop.name)}</span>}
      <PlatformSign departure={leading} />
      {stop?.walkingDistanceMeters === undefined ? null : (
        <span className="way-out-distance">
          {t('board.walkingDistance', { meters: numberText(stop.walkingDistanceMeters) })}
        </span>
      )}
      {children}
    </span>
  )
}

export function WalkGate({ walkingDistanceMeters }: { walkingDistanceMeters: number }) {
  return (
    <span className="walk-gate" aria-hidden="true">
      <span className="walk-gate-chip">
        <WalkIcon />
      </span>
      <span className="walk-gate-time">{t('age.minutes', { n: walkingMinutesShown(walkingDistanceMeters) })}</span>
    </span>
  )
}

function departureKey(departure: Departure): string {
  return `${departure.tripId}|${departure.timetabledAt}`
}

interface DepartureTimesProps {
  stop: WayOutStop
  reference: NotesReference
  walkingDistanceMeters: number | undefined
  now: number
}

export function DepartureTimes({ stop, reference, walkingDistanceMeters, now }: DepartureTimesProps) {
  const fineNow = useFineNow(now)
  const tooLate = (departure: Departure) => isTooLate(departure, walkingDistanceMeters, fineNow)
  const anyTooLate = stop.nextDepartures.some(tooLate)
  const walkEndsAt =
    walkingDistanceMeters === undefined ? fineNow : fineNow + walkingMilliseconds(walkingDistanceMeters)
  const beforeWalk = anyTooLate
    ? stop.nextDepartures.filter((departure) => effectiveAtMilliseconds(departure) < walkEndsAt)
    : []
  const afterWalk = stop.nextDepartures.slice(beforeWalk.length)
  const nextDeparture = stop.nextDepartures.find(
    (departure) =>
      !departure.cancelled && !tooLate(departure) && effectiveAtMilliseconds(departure) === stop.nextCountingAt,
  )
  const token = (departure: Departure) => (
    <DepartureToken
      key={departureKey(departure)}
      departure={departure}
      reference={reference}
      tooLate={tooLate(departure)}
      next={departure === nextDeparture}
      now={now}
    />
  )
  const groups: { key: string; cells: ComponentChildren[] }[] = [
    ...(stop.lastDeparted === undefined
      ? []
      : [
          {
            key: `departed|${departureKey(stop.lastDeparted)}`,
            cells: [<DepartedMark key="departed" departure={stop.lastDeparted} reference={reference} now={now} />],
          },
        ]),
    ...beforeWalk.map((departure) => ({ key: departureKey(departure), cells: [token(departure)] })),
  ]
  const [firstAfterWalk, ...laterAfterWalk] = afterWalk

  if (walkingDistanceMeters !== undefined && anyTooLate) {
    groups.push({
      key: 'walk',
      cells: [
        <WalkGate key="gate" walkingDistanceMeters={walkingDistanceMeters} />,
        ...(firstAfterWalk === undefined ? [] : [token(firstAfterWalk)]),
      ],
    })
    groups.push(...laterAfterWalk.map((departure) => ({ key: departureKey(departure), cells: [token(departure)] })))
  } else {
    groups.push(...afterWalk.map((departure) => ({ key: departureKey(departure), cells: [token(departure)] })))
  }

  return (
    <span className="way-out-times" {...componentMarkOf(ComponentMark.WayOutTimes)}>
      {groups.map(({ key, cells }) => (
        <span key={key} className="time-group">
          {cells}
        </span>
      ))}
    </span>
  )
}
