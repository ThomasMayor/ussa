import { groupByStop, type Reach, type StopGroup, type TransportMode } from '@nearby-departures/core'
import { useId } from 'preact/hooks'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { FavouriteToggle } from '../favourites/favourite-toggle.tsx'
import { StopModes, StopModesPlace } from './stop-modes.tsx'
import { stopDisplayName } from './stop-name.ts'
import type { ShownBoard } from './use-nearby-board.ts'
import type { LineHiding } from './board-list.tsx'
import type { LineOpening } from '../line/line-opening.ts'
import { WayOutRow } from './way-out-row.tsx'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'

interface ShownStop {
  name: string
  modes: readonly TransportMode[]
  walkingDistanceMeters?: number
}

interface StopGroupSectionProps {
  group: StopGroup
  stop: ShownStop | undefined
  stops: ReadonlyMap<string, ShownStop>
  now: number
  reach: Reach
  hiding: LineHiding | undefined
  onOpenLine: ((opening: LineOpening) => void) | undefined
  lead: boolean
}

function emptyTextOf(stopId: string, hiding: LineHiding | undefined): string {
  return hiding?.stopsOnlyHidden.includes(stopId) === true ? t('board.stopOnlyHiddenLines') : t('board.stopEmpty')
}

function StopGroupSection({ group, stop, stops, now, reach, hiding, onOpenLine, lead }: StopGroupSectionProps) {
  const nameId = useId()
  const leadMark = lead ? componentMarkOf(ComponentMark.BoardLead) : {}
  const walkingDistanceMeters = stops.get(group.stopId)?.walkingDistanceMeters
  return (
    <section className="stop-group" aria-labelledby={nameId}>
      <div className="stop-group-header">
        <h2 className="stop-group-title">
          <span className="stop-group-name" id={nameId}>
            {stop === undefined ? group.stopId : stopDisplayName(stop.name)}
          </span>
          <StopModes modes={stop?.modes ?? []} place={StopModesPlace.StopGroup} />
          {walkingDistanceMeters === undefined ? null : (
            <span className="stop-group-distance">
              {t('board.walkingDistance', { meters: numberText(walkingDistanceMeters) })}
            </span>
          )}
        </h2>
        {stop === undefined ? null : (
          <FavouriteToggle
            stop={{ id: group.stopId, name: stop.name, modes: stop.modes }}
            className="favourite-toggle-group"
          />
        )}
      </div>
      {group.wayOuts.length === 0 ? (
        <p className="stop-empty" {...leadMark}>
          {emptyTextOf(group.stopId, hiding)}
        </p>
      ) : (
        <ul className="departures" aria-labelledby={nameId}>
          {group.wayOuts.map((wayOut, at) => (
            <WayOutRow
              key={wayOut.key}
              lead={lead && at === 0}
              wayOut={wayOut}
              stops={stops}
              now={now}
              reach={reach}
              expanded={false}
              showStopName={false}
              onHideLine={hiding?.onHideLine}
              onOpenLine={onOpenLine}
              onToggleOtherStops={() => undefined}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

interface StopGroupsProps {
  board: ShownBoard
  now: number
  reach: Reach
  hiding: LineHiding | undefined
  onOpenLine?: ((opening: LineOpening) => void) | undefined
}

export function StopGroups({ board, now, reach, hiding, onOpenLine }: StopGroupsProps) {
  const stops = new Map<string, ShownStop>(board.stops.map((stop) => [stop.id, stop]))
  return (
    <div
      className="stop-groups"
      role="group"
      aria-label={t('board.departures')}
      tabIndex={-1}
      {...focusMarkOf(FocusMark.List)}
    >
      {groupByStop(board.departures, now, board.stops, reach).map((group, at) => (
        <StopGroupSection
          key={group.stopId}
          lead={at === 0}
          group={group}
          stop={stops.get(group.stopId)}
          stops={stops}
          now={now}
          reach={reach}
          hiding={hiding}
          onOpenLine={onOpenLine}
        />
      ))}
    </div>
  )
}
