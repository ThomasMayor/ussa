import { type Departure, judgedWalkingDistanceOf, type Reach, type WayOutStop } from '@nearby-departures/core'
import { conjunctionText } from '../i18n/list.ts'
import { t } from '../i18n/t.ts'
import { ChevronIcon } from '../ui/icons.tsx'
import { notesReferenceOf } from './departure-time.tsx'
import { DepartureTimes, leadingDepartureOf, type StopInfo, StopMeta } from './departure-times.tsx'
import { RowNote } from './row-note.tsx'
import { stopDisplayName } from './stop-name.ts'

function otherStopsLabel(otherStops: readonly WayOutStop[], stops: ReadonlyMap<string, StopInfo>): string {
  const names = otherStops.map(({ stopId }) => {
    const stop = stops.get(stopId)
    return stop === undefined ? stopId : stopDisplayName(stop.name)
  })
  return t('board.otherStops', { stops: conjunctionText(names) })
}

interface OtherStopsToggleProps {
  otherStops: readonly WayOutStop[]
  stops: ReadonlyMap<string, StopInfo>
  expanded: boolean
  onToggle: (event: MouseEvent) => void
}

export function OtherStopsToggle({ otherStops, stops, expanded, onToggle }: OtherStopsToggleProps) {
  if (otherStops.length === 0) {
    return null
  }

  return (
    <button type="button" className="other-stops-toggle" aria-expanded={expanded} onClick={onToggle}>
      <span className="other-stops-chip">
        {t('board.otherStopsCount', { n: otherStops.length })}
        <ChevronIcon up={expanded} size={13} />
      </span>{' '}
      <span className="visually-hidden">{otherStopsLabel(otherStops, stops)}</span>
    </button>
  )
}

interface OtherStopsPanelProps {
  otherStops: readonly WayOutStop[]
  stops: ReadonlyMap<string, StopInfo>
  rowLeading: Departure | undefined
  now: number
  reach: Reach
}

export function OtherStopsPanel({ otherStops, stops, rowLeading, now, reach }: OtherStopsPanelProps) {
  return (
    <div className="other-stops" role="group" aria-label={otherStopsLabel(otherStops, stops)}>
      {otherStops.map((otherStop) => {
        const walkingDistanceMeters = judgedWalkingDistanceOf(reach, stops.get(otherStop.stopId)?.walkingDistanceMeters)
        const leading = leadingDepartureOf(otherStop, walkingDistanceMeters, now)
        const reference = notesReferenceOf(rowLeading, leading)
        return (
          <div className="other-stop" key={otherStop.stopId}>
            <span className="other-stop-main">
              <StopMeta
                stop={stops.get(otherStop.stopId)}
                leading={leading}
                withStopName={true}
                lead={
                  <span className="other-stop-also" aria-hidden="true">
                    {t('row.also')}
                  </span>
                }
              />
              <RowNote stop={otherStop} reference={reference} now={now} />
            </span>
            <DepartureTimes
              stop={otherStop}
              reference={reference}
              walkingDistanceMeters={walkingDistanceMeters}
              now={now}
            />
          </div>
        )
      })}
    </div>
  )
}
