import { BoardView, type HiddenLine, type Reach, type WayOut, never } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { Attribution } from '../ui/attribution.tsx'
import type { LineOpening } from '../line/line-opening.ts'
import { PullIcon } from '../ui/icons.tsx'
import { pullTriggerPixels, usePullToRefresh } from './pull-to-refresh.ts'
import { StopGroups } from './stop-groups.tsx'
import { useDepartureMotion } from './use-departure-motion.ts'
import type { KeptScroll } from './scroll-hold.ts'
import { useScrollHold } from './use-scroll-hold.ts'
import type { ShownBoard } from './use-nearby-board.ts'
import { WayOutRow } from './way-out-row.tsx'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'

export interface KeptList extends KeptScroll {
  expandedPairs: ReadonlySet<string>
}

interface WayOutListProps {
  board: ShownBoard
  wayOuts: readonly WayOut[]
  showStopName: boolean
  now: number
  reach: Reach
  onHideLine: ((line: HiddenLine) => Promise<boolean>) | undefined
  onOpenLine: ((opening: LineOpening) => void) | undefined
  expandedPairs: ReadonlySet<string>
  onExpandedPairsChange: (change: (current: ReadonlySet<string>) => ReadonlySet<string>) => void
}

function isExpanded(wayOut: WayOut, expandedPairs: ReadonlySet<string>): boolean {
  return wayOut.pairs.some((pair) => expandedPairs.has(pair))
}

function toggledPairs(
  wayOut: WayOut,
  expandedPairs: ReadonlySet<string>,
  boardPairs: ReadonlySet<string>,
): ReadonlySet<string> {
  const next = new Set([...expandedPairs].filter((pair) => boardPairs.has(pair)))
  if (isExpanded(wayOut, expandedPairs)) {
    for (const pair of wayOut.pairs) {
      next.delete(pair)
    }
  } else {
    for (const pair of wayOut.pairs) {
      next.add(pair)
    }
  }

  return next
}

function WayOutList({
  board,
  wayOuts,
  showStopName,
  now,
  reach,
  onHideLine,
  onOpenLine,
  expandedPairs,
  onExpandedPairsChange,
}: WayOutListProps) {
  const stops = new Map(board.stops.map((stop) => [stop.id, stop]))
  const boardPairs = new Set(wayOuts.flatMap(({ pairs }) => pairs))

  return (
    <ul className="departures" aria-label={t('board.departures')} tabIndex={-1} {...focusMarkOf(FocusMark.List)}>
      {wayOuts.map((wayOut, at) => (
        <WayOutRow
          key={wayOut.key}
          lead={at === 0}
          wayOut={wayOut}
          stops={stops}
          now={now}
          reach={reach}
          expanded={isExpanded(wayOut, expandedPairs)}
          showStopName={showStopName}
          onHideLine={onHideLine}
          onOpenLine={onOpenLine}
          onToggleOtherStops={() => {
            onExpandedPairsChange((current) => toggledPairs(wayOut, current, boardPairs))
          }}
        />
      ))}
    </ul>
  )
}

export interface LineHiding {
  onHideLine: (line: HiddenLine) => Promise<boolean>
  stopsOnlyHidden: readonly string[]
}

interface ViewContentProps extends Omit<WayOutListProps, 'onHideLine'> {
  boardView: BoardView
  hiding: LineHiding | undefined
}

function ViewContent({ boardView, hiding, ...list }: ViewContentProps) {
  switch (boardView) {
    case BoardView.ByLine:
      return <WayOutList {...list} onHideLine={hiding?.onHideLine} />
    case BoardView.ByStop:
      return (
        <StopGroups board={list.board} now={list.now} reach={list.reach} hiding={hiding} onOpenLine={list.onOpenLine} />
      )
    default:
      return never(boardView)
  }
}

interface BoardListProps {
  board: ShownBoard
  boardView: BoardView
  showStopName: boolean
  wayOuts: readonly WayOut[]
  now: number
  reach: Reach
  hiding: LineHiding | undefined
  onRefresh: () => void
  onOpenLine?: ((opening: LineOpening) => void) | undefined
  kept?: KeptList | undefined
  onKeep?: ((kept: KeptList) => void) | undefined
  end?: ComponentChildren
}

export function BoardList({
  board,
  boardView,
  showStopName,
  wayOuts,
  now,
  reach,
  hiding,
  onRefresh,
  onOpenLine,
  kept,
  onKeep,
  end,
}: BoardListProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [restored] = useState(kept)
  const [expandedInView, setExpandedInView] = useState<{ view: BoardView; pairs: ReadonlySet<string> }>(() => ({
    view: boardView,
    pairs: restored?.expandedPairs ?? new Set(),
  }))
  const expandedPairs = expandedInView.pairs

  if (expandedInView.view !== boardView) {
    setExpandedInView({ view: boardView, pairs: new Set() })
  }

  const shownViewRef = useRef(boardView)
  const pulled = usePullToRefresh(scrollerRef, onRefresh)
  useDepartureMotion(scrollerRef, wayOuts, now)

  const holdRef = useScrollHold(scrollerRef, restored)
  const keep = (pairs: ReadonlySet<string>) => {
    const scroll = holdRef.current?.kept()

    if (scroll !== undefined) {
      onKeep?.({ ...scroll, expandedPairs: pairs })
    }
  }

  useEffect(() => {
    if (shownViewRef.current === boardView) {
      return
    }

    shownViewRef.current = boardView
    holdRef.current?.forget()

    if (scrollerRef.current !== null) {
      scrollerRef.current.scrollTop = 0
    }
  }, [boardView, holdRef])

  return (
    <div
      className="board-scroller"
      data-testid="board-scroller"
      {...componentMarkOf(ComponentMark.BoardBody)}
      ref={scrollerRef}
      onScroll={() => {
        holdRef.current?.scrolled()
        keep(expandedPairs)
      }}
    >
      <div className="pull-indicator" aria-hidden="true" style={{ height: pulled }}>
        <PullIcon ready={pulled >= pullTriggerPixels} size={22} />
      </div>
      <div className="fresh-sweep" aria-hidden="true">
        <div className="fresh-sweep-bar" {...componentMarkOf(ComponentMark.FreshSweepBar)} />
      </div>
      <ViewContent
        boardView={boardView}
        board={board}
        wayOuts={wayOuts}
        showStopName={showStopName}
        now={now}
        reach={reach}
        hiding={hiding}
        onOpenLine={
          onOpenLine === undefined
            ? undefined
            : (opening) => {
                keep(expandedPairs)
                onOpenLine(opening)
              }
        }
        expandedPairs={expandedPairs}
        onExpandedPairsChange={(change) => {
          const changed = change(expandedPairs)
          setExpandedInView({ view: boardView, pairs: changed })
          keep(changed)
        }}
      />
      {end}
      <Attribution />
    </div>
  )
}
