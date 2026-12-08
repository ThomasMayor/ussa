import {
  type Departure,
  type HiddenLine,
  hiddenLineOf,
  judgedWalkingDistanceOf,
  never,
  type Reach,
  type WayOut,
  type WayOutStop,
} from '@nearby-departures/core'
import { useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'
import type { LineOpening } from '../line/line-opening.ts'
import { EyeOffIcon } from '../ui/icons.tsx'
import { notesReferenceOf } from './departure-time.tsx'
import { DepartureTimes, leadingDepartureOf, type StopInfo, StopMeta } from './departure-times.tsx'
import { LineBadge } from './line-badge.tsx'
import { modeLabel } from './mode-label.ts'
import { playSwipe, reducedMotionQuery, SwipeMotion } from './motion.ts'
import { OtherStopsPanel, OtherStopsToggle } from './other-stops.tsx'
import { RowNote } from './row-note.tsx'
import { rowOpenerAttributes } from './row-opener.ts'
import { rowKeyOf } from './row-key.ts'
import { SwipeOutcome, useRowSwipe } from './row-swipe.ts'

export interface WayOutRowProps {
  wayOut: WayOut
  stops: ReadonlyMap<string, StopInfo>
  now: number
  reach: Reach
  expanded: boolean
  showStopName?: boolean
  onToggleOtherStops: () => void
  onHideLine?: ((line: HiddenLine) => Promise<boolean>) | undefined
  onOpenLine?: ((opening: LineOpening) => void) | undefined
  actionsOpenAtStart?: boolean
  lead?: boolean
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(reducedMotionQuery).matches
}

interface ReleasedSwipe {
  offset: number
  pastPoint: boolean
}

function cancelRowMotion(row: HTMLElement): void {
  if (typeof row.getAnimations === 'function') {
    for (const animation of row.getAnimations()) {
      animation.cancel()
    }
  }
}

function lineOpeningOf(wayOut: WayOut, leading: Departure | undefined): LineOpening | undefined {
  if (leading === undefined) {
    return undefined
  }

  return {
    mode: wayOut.mode,
    lineCode: wayOut.lineCode,
    lineColour: wayOut.lineColour,
    pairs: wayOut.pairs,
    stopIds: [wayOut.attachedStopId, ...wayOut.otherStops.map(({ stopId }) => stopId)],
    rowStopId: wayOut.attachedStopId,
    title: leading.destination,
    titleDestinationId: leading.destinationId,
  }
}

function ownControl(action: () => void): (event: MouseEvent) => void {
  return (event) => {
    event.stopPropagation()
    action()
  }
}

interface DestinationProps {
  wayOut: WayOut
  destination: string | undefined
  openLine: (() => void) | undefined
}

function Destination({ wayOut, destination, openLine }: DestinationProps) {
  if (openLine === undefined || destination === undefined) {
    return (
      <span className="way-out-heading">
        <span className="visually-hidden">{t('row.direction')} </span>
        <span className="way-out-destination">{destination}</span>
      </span>
    )
  }

  return (
    <span className="way-out-heading">
      <button
        type="button"
        className="way-out-open"
        aria-label={t('line.open', { mode: modeLabel(wayOut.mode), line: wayOut.lineCode, destination })}
        {...rowOpenerAttributes(wayOut.pairs, wayOut.attachedStopId)}
        onClick={ownControl(openLine)}
      >
        <span className="way-out-destination">{destination}</span>
      </button>
    </span>
  )
}

function SwipeUnderlay({ offset, pastPoint, lineCode }: { offset: number; pastPoint: boolean; lineCode: string }) {
  const className = [
    'swipe-underlay',
    offset > 0 ? 'swipe-underlay-from-left' : 'swipe-underlay-from-right',
    pastPoint ? 'swipe-underlay-past' : '',
  ]
    .filter((part) => part !== '')
    .join(' ')

  return (
    <div className={className} aria-hidden="true">
      <span className="swipe-label">
        <EyeOffIcon size={20} />
        <span>{pastPoint ? t('board.swipe.release', { line: lineCode }) : t('board.swipe.drag')}</span>
      </span>
    </div>
  )
}

export function WayOutRow({
  wayOut,
  stops,
  now,
  reach,
  expanded,
  showStopName = true,
  onToggleOtherStops,
  onHideLine,
  onOpenLine,
  actionsOpenAtStart = false,
  lead = false,
}: WayOutRowProps) {
  const itemRef = useRef<HTMLLIElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const [actionsOpen, setActionsOpen] = useState(actionsOpenAtStart)
  const [released, setReleased] = useState<ReleasedSwipe | undefined>(undefined)
  const reduced = prefersReducedMotion()
  const hide = (): Promise<boolean> => onHideLine?.(hiddenLineOf(wayOut)) ?? Promise.resolve(false)

  const swipeBack = async (row: HTMLDivElement, from: number) => {
    setReleased({ offset: from, pastPoint: false })
    await playSwipe(row, SwipeMotion.SwipeBack, from, 0)
    setReleased(undefined)
  }

  const slideOutThenHide = async (row: HTMLDivElement, offset: number) => {
    const slidOut = Math.sign(offset) * row.offsetWidth
    setReleased({ offset, pastPoint: true })
    await playSwipe(row, SwipeMotion.SlideOut, offset, slidOut)

    if (!(await hide())) {
      cancelRowMotion(row)
      await swipeBack(row, slidOut)
    }
  }

  const swipe = useRowSwipe({
    enabled: onHideLine !== undefined,
    rowWidth: () => itemRef.current?.getBoundingClientRect().width ?? 0,
    viewportWidth: () => window.innerWidth,
    onDragStart: () => {
      if (rowRef.current !== null) {
        cancelRowMotion(rowRef.current)
      }

      setReleased(undefined)
    },
    onRelease: (outcome, offset) => {
      const row = rowRef.current

      switch (outcome) {
        case SwipeOutcome.Hide:
          if (row === null || reduced) {
            void hide()
            return
          }

          void slideOutThenHide(row, offset)
          return
        case SwipeOutcome.Return:
          if (row !== null && offset !== 0 && !reduced) {
            void swipeBack(row, offset)
          }

          return
        default:
          return never(outcome)
      }
    },
  })
  const attached: WayOutStop = {
    stopId: wayOut.attachedStopId,
    nextDepartures: wayOut.nextDepartures,
    ...(wayOut.lastDeparted === undefined ? {} : { lastDeparted: wayOut.lastDeparted }),
    ...(wayOut.nextCountingAt === undefined ? {} : { nextCountingAt: wayOut.nextCountingAt }),
  }
  const walkingDistanceMeters = judgedWalkingDistanceOf(reach, stops.get(wayOut.attachedStopId)?.walkingDistanceMeters)
  const leading = leadingDepartureOf(attached, walkingDistanceMeters, now)
  const reference = notesReferenceOf(leading, leading)
  const underlay: ReleasedSwipe | undefined = reduced
    ? undefined
    : swipe.dragged
      ? { offset: swipe.offset, pastPoint: swipe.pastPoint }
      : released
  const badge = <LineBadge mode={wayOut.mode} lineCode={wayOut.lineCode} lineColour={wayOut.lineColour} />
  const opening = onOpenLine === undefined ? undefined : lineOpeningOf(wayOut, leading)
  const openLine =
    onOpenLine === undefined || opening === undefined
      ? undefined
      : () => {
          onOpenLine(opening)
        }

  return (
    <li
      className={onHideLine === undefined ? 'way-out' : 'way-out way-out-swipeable'}
      ref={itemRef}
      {...rowKeyOf(wayOut.attachedStopId, wayOut.key)}
      {...(lead ? componentMarkOf(ComponentMark.BoardLead) : {})}
      onPointerDown={swipe.onPointerDown}
      onPointerMove={swipe.onPointerMove}
      onPointerUp={swipe.onPointerUp}
      onPointerCancel={swipe.onPointerCancel}
      onClickCapture={swipe.onClickCapture}
    >
      {underlay === undefined ? null : (
        <SwipeUnderlay offset={underlay.offset} pastPoint={underlay.pastPoint} lineCode={wayOut.lineCode} />
      )}
      {swipe.dragged && reduced && swipe.pastPoint ? (
        <span className="swipe-chip" aria-hidden="true">
          <EyeOffIcon size={20} />
          <span>{t('board.swipe.release', { line: wayOut.lineCode })}</span>
        </span>
      ) : null}
      <div
        className={openLine === undefined ? 'way-out-row' : 'way-out-row way-out-row-opens'}
        ref={rowRef}
        style={swipe.dragged && !reduced ? { transform: `translateX(${String(swipe.offset)}px)` } : undefined}
        onClick={openLine}
      >
        {onHideLine === undefined ? (
          badge
        ) : (
          <button
            type="button"
            className="line-badge-button"
            aria-label={t('board.line.actions', { mode: modeLabel(wayOut.mode), line: wayOut.lineCode })}
            aria-expanded={actionsOpen}
            onClick={ownControl(() => {
              setActionsOpen((open) => !open)
            })}
          >
            {badge}
          </button>
        )}
        <span className="way-out-main">
          <Destination wayOut={wayOut} destination={leading?.destination} openLine={openLine} />
          <StopMeta stop={stops.get(wayOut.attachedStopId)} leading={leading} withStopName={showStopName}>
            <OtherStopsToggle
              otherStops={wayOut.otherStops}
              stops={stops}
              expanded={expanded}
              onToggle={ownControl(onToggleOtherStops)}
            />
          </StopMeta>
          <RowNote stop={attached} reference={reference} now={now} />
        </span>
        <DepartureTimes stop={attached} reference={reference} walkingDistanceMeters={walkingDistanceMeters} now={now} />
        {expanded && wayOut.otherStops.length > 0 ? (
          <OtherStopsPanel otherStops={wayOut.otherStops} stops={stops} rowLeading={leading} now={now} reach={reach} />
        ) : null}
      </div>
      {actionsOpen && onHideLine !== undefined ? (
        <div className="line-actions">
          <button
            type="button"
            className="line-actions-hide"
            onClick={() => {
              void hide()
            }}
          >
            <EyeOffIcon size={20} />
            <span>{t('board.line.hide', { line: wayOut.lineCode })}</span>
          </button>
          <span className="line-actions-hint">{t('board.line.hideHint')}</span>
        </div>
      ) : null}
    </li>
  )
}
