import type { LineDeparture } from '@nearby-departures/core'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { DepartureToken, notesReferenceOf } from '../board/departure-time.tsx'
import { DepartedMark, WalkGate } from '../board/departure-times.tsx'
import { PlatformSign } from '../board/platform-sign.tsx'
import { rowKeyOf } from '../board/row-key.ts'
import { stopDisplayName } from '../board/stop-name.ts'
import { FocusMark, focusMarkOf } from '../ui/dom-marks.ts'

interface LineStop {
  id: string
  name: string
  walkingDistanceMeters?: number
}

function departureKeyOf({ departure, stopId }: LineDeparture): string {
  return `${stopId}|${departure.tripId}|${departure.timetabledAt}`
}

function isCatchable({ state }: LineDeparture): boolean {
  return !state.departed && !state.cancelled && !state.tooLate
}

function rowClassOf({ state }: LineDeparture): string {
  return !state.cancelled && (state.departed || state.tooLate) ? 'line-row line-row-toned' : 'line-row'
}

interface LineRowProps {
  shown: LineDeparture
  stop: LineStop | undefined
  titleDestinationId: string
  next: boolean
  now: number
  showsDistance: boolean
}

function LineTime({ shown, stop, next, now }: Omit<LineRowProps, 'titleDestinationId' | 'showsDistance'>) {
  const { departure, state } = shown
  const reference = notesReferenceOf(departure, departure)

  if (state.departed) {
    return <DepartedMark departure={departure} reference={reference} now={now} />
  }

  const token = (
    <DepartureToken departure={departure} reference={reference} tooLate={state.tooLate} next={next} now={now} />
  )

  if (!state.tooLate || stop?.walkingDistanceMeters === undefined) {
    return token
  }

  return (
    <>
      {token}
      <WalkGate walkingDistanceMeters={stop.walkingDistanceMeters} />
    </>
  )
}

function LineRow({ shown, stop, titleDestinationId, next, now, showsDistance }: LineRowProps) {
  const { departure } = shown
  const destination = departure.destination

  return (
    <li className={rowClassOf(shown)} {...rowKeyOf(shown.stopId, departureKeyOf(shown))}>
      <span className="line-row-main">
        <span className="line-row-stop-line">
          <span className="line-row-stop">{stopDisplayName(stop?.name ?? shown.stopId)}</span>{' '}
          <PlatformSign departure={departure} />
          {!showsDistance || stop?.walkingDistanceMeters === undefined ? null : (
            <>
              {' '}
              <span className="way-out-distance">
                {t('board.walkingDistance', { meters: numberText(stop.walkingDistanceMeters) })}
              </span>
            </>
          )}
        </span>
        {departure.destinationId === titleDestinationId ? null : (
          <span className="line-row-destination">
            <span aria-hidden="true">{t('line.destination', { destination })}</span>
            <span className="visually-hidden">{t('departure.towardsSpoken', { destination })}</span>
          </span>
        )}
      </span>
      <span className="way-out-times line-row-times">
        <span className="time-group">
          <LineTime shown={shown} stop={stop} next={next} now={now} />
        </span>
      </span>
    </li>
  )
}

interface LineRowsProps {
  departures: readonly LineDeparture[]
  stops: readonly LineStop[]
  titleDestinationId: string
  now: number
  showsDistances: boolean
}

export function LineRows({ departures, stops, titleDestinationId, now, showsDistances }: LineRowsProps) {
  const stopsById = new Map(stops.map((stop) => [stop.id, stop]))
  const next = departures.find(isCatchable)

  return (
    <ul
      className="departures line-departures"
      aria-label={t('board.departures')}
      tabIndex={-1}
      {...focusMarkOf(FocusMark.List)}
    >
      {departures.map((shown) => (
        <LineRow
          key={departureKeyOf(shown)}
          shown={shown}
          stop={stopsById.get(shown.stopId)}
          titleDestinationId={titleDestinationId}
          next={shown === next}
          now={now}
          showsDistance={showsDistances}
        />
      ))}
    </ul>
  )
}
