import { BoardScreenState, type LineDepartures, lineDeparturesOf, never, Reach } from '@nearby-departures/core'
import { useRef, useState } from 'preact/hooks'
import type { ArrivalKind, LineScreenEntry, ReturnTarget } from '../app/use-screen-history.ts'
import { FirstActivationField } from '../activation/activation-field.tsx'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { Attribution } from '../ui/attribution.tsx'
import { boardBannerOf, boardReasonOf } from '../board/board-status.tsx'
import { showsBoard } from '../board/board-screen-rules.tsx'
import { dataAgeReadingOf, dataAgeStatus } from '../board/data-age.tsx'
import { FailureBanner } from '../board/failure-banner.tsx'
import { FineClock, useFineNow } from '../board/fine-clock.tsx'
import { LineBadge } from '../board/line-badge.tsx'
import { modeLabel } from '../board/mode-label.ts'
import { MotionKind, playMotion } from '../board/motion.ts'
import { pullTriggerPixels, usePullToRefresh } from '../board/pull-to-refresh.ts'
import { useScrollHold } from '../board/use-scroll-hold.ts'
import type { BoardScreenView, ShownBoard } from '../board/use-nearby-board.ts'
import { ScreenBody, useScreenFocus } from '../board/use-screen-focus.ts'
import { MenuControl } from '../menu/app-menu.tsx'
import {
  noPlaceDropNotice,
  type PlaceDropNotice,
  placeDroppedAnnouncement,
  usePlaceDropSeenAtTheNextTap,
} from '../place/place-drop-notice.tsx'
import {
  type FailureContext,
  loadingMessage,
  StateIcon,
  type StateMessage,
  stateMessageOf,
  StateTone,
} from '../states/state-copy.ts'
import { retryAction, type StateAction, StateCard } from '../states/state-message.tsx'
import type { Banner } from '../states/status-banner.ts'
import { ComponentMark, componentMarkOf, componentMarkSelector, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'
import { BackIcon, PullIcon } from '../ui/icons.tsx'
import { LineRows } from './line-rows.tsx'

type LineIdentity = Pick<LineScreenEntry, 'mode' | 'lineCode' | 'lineColour'>

export interface LineScreenProps {
  view: BoardScreenView
  line: Pick<LineScreenEntry, 'pairs' | 'stopIds' | 'title' | 'titleDestinationId' | 'mode' | 'lineCode' | 'lineColour'>
  reach: Reach
  placeName?: string | undefined
  placeDropNotice?: PlaceDropNotice | undefined
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
  boardKey: string
  heardReasons: Map<string, string> | undefined
  onBack: () => void
}

function lineEmptyMessage(stopIds: readonly string[]): StateMessage {
  return {
    icon: StateIcon.Clock,
    tone: StateTone.Quiet,
    title: t('state.lineEmpty.title'),
    text: stopIds.length > 1 ? t('state.lineEmpty.text') : t('state.lineEmpty.textOneStop'),
  }
}

function lineCardOf(
  state: BoardScreenState,
  context: FailureContext | undefined,
  stopIds: readonly string[],
): StateMessage {
  switch (state) {
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.NoStopNearby:
      return lineEmptyMessage(stopIds)
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
      return loadingMessage()
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.StopNotFound:
      return stateMessageOf(state, context) ?? lineEmptyMessage(stopIds)
    default:
      return never(state)
  }
}

function retriesFrom(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.ServerError:
      return true
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

function coversTheHour(state: BoardScreenState, board: ShownBoard, stopIds: readonly string[]): boolean {
  const partial = board.partialStopIds

  return state === BoardScreenState.Live && partial !== undefined && stopIds.every((id) => !partial.includes(id))
}

export interface LineHeaderProps {
  title: string
  identity: LineIdentity
  state: BoardScreenState
  board: ShownBoard | undefined
  boardNow: number
  onBack: () => void
  onRefresh: () => void
}

export function LineHeader({ title, identity, state, board, boardNow, onBack, onRefresh }: LineHeaderProps) {
  const now = useFineNow(boardNow)
  const status = board === undefined ? undefined : dataAgeStatus(dataAgeReadingOf(board.generatedAt, now, state))
  const sub =
    status === undefined
      ? undefined
      : t('line.sub', { mode: modeLabel(identity.mode), line: identity.lineCode, status })

  return (
    <header className="board-header stop-header line-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
      <button type="button" className="icon-button back-button" aria-label={t('board.back')} onClick={onBack}>
        <BackIcon size={24} />
      </button>
      <LineBadge mode={identity.mode} lineCode={identity.lineCode} lineColour={identity.lineColour} />
      <div className="stop-title">
        <h1 className="stop-title-name" tabIndex={-1} {...focusMarkOf(FocusMark.Heading)}>
          <span aria-hidden="true">{t('line.title', { destination: title })}</span>
          <span className="visually-hidden">{t('line.titleSpoken', { destination: title })}</span>
        </h1>
        {sub === undefined ? null : (
          <button
            type="button"
            className="stop-refresh"
            aria-label={t('board.refresh', { status: sub })}
            onClick={onRefresh}
          >
            <span className="stop-status">{sub}</span>
          </button>
        )}
      </div>
      <MenuControl />
    </header>
  )
}

function LineBanner({
  bannerAt,
  boardNow,
  busy,
  onRetry,
}: {
  bannerAt: (now: number) => Banner | undefined
  boardNow: number
  busy: boolean
  onRetry: () => void
}) {
  const banner = bannerAt(useFineNow(boardNow))

  return banner === undefined ? null : <FailureBanner banner={banner} busy={busy} onRetry={onRetry} />
}

interface LineListProps {
  departures: LineDepartures
  board: ShownBoard
  titleDestinationId: string
  now: number
  showsDistances: boolean
  endsTheHour: boolean
  onRefresh: () => void
}

function LineList({
  departures,
  board,
  titleDestinationId,
  now,
  showsDistances,
  endsTheHour: ends,
  onRefresh,
}: LineListProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const pulled = usePullToRefresh(scrollerRef, onRefresh)
  const holdRef = useScrollHold(scrollerRef)

  return (
    <div
      className="board-scroller"
      ref={scrollerRef}
      onScroll={() => {
        holdRef.current?.scrolled()
      }}
    >
      <div className="pull-indicator" aria-hidden="true" style={{ height: pulled }}>
        <PullIcon ready={pulled >= pullTriggerPixels} size={22} />
      </div>
      <div className="fresh-sweep" aria-hidden="true">
        <div className="fresh-sweep-bar" {...componentMarkOf(ComponentMark.FreshSweepBar)} />
      </div>
      <LineRows
        departures={departures.departures}
        stops={board.stops}
        titleDestinationId={titleDestinationId}
        now={now}
        showsDistances={showsDistances}
      />
      {ends ? <p className="line-end">{t('line.end')}</p> : null}
      <Attribution />
    </div>
  )
}

function PlaceStrip({ placeName, placeDropped }: { placeName: string | undefined; placeDropped: boolean }) {
  if (placeName !== undefined) {
    return <p className="line-place-strip">{t('line.aroundPlace', { name: placeName })}</p>
  }

  return placeDropped ? <p className="line-place-strip">{t('place.dropped')}</p> : null
}

export function LineScreen({
  view,
  line,
  reach,
  placeName,
  placeDropNotice = noPlaceDropNotice,
  arrival,
  returnTo,
  boardKey,
  heardReasons,
  onBack,
}: LineScreenProps) {
  const container = useRef<HTMLElement>(null)
  usePlaceDropSeenAtTheNextTap(placeDropNotice)
  const [retriedAfterAnswer, setRetriedAfterAnswer] = useState<number | undefined>(undefined)
  const board = showsBoard(view.screenState) ? view.board : undefined
  const departures =
    board === undefined ? undefined : lineDeparturesOf(board, line.pairs, line.stopIds, view.now, reach)
  const shownDepartures = departures !== undefined && departures.departures.length > 0 ? departures : undefined
  const showsList = board !== undefined && shownDepartures !== undefined
  const card = showsList ? undefined : lineCardOf(view.screenState, view.failureContext, line.stopIds)
  const busy = retriedAfterAnswer === view.answerNumber
  const bannerAt = (now: number): Banner | undefined =>
    board === undefined || !showsList
      ? undefined
      : boardBannerOf(view.screenState, view.failureContext, board.generatedAt, Math.max(now, view.now))
  const banner = bannerAt(view.now)

  const focus = useScreenFocus({
    container,
    arrival,
    returnTo,
    snapshot: {
      state: view.screenState,
      body: showsList ? ScreenBody.List : ScreenBody.Card,
      title: card?.title ?? '',
      text: card?.text ?? '',
      reason: boardReasonOf(view.screenState, view.failureContext),
      dataAt: view.board?.generatedAt ?? '',
      answerNumber: view.answerNumber,
    },
    reasonMessageAt: (now) => {
      const shown = bannerAt(now)

      return shown === undefined ? '' : announce(shown.text)
    },
    copy: {
      arrival: announce(t('announce.departuresShown')),
      shown: announce(t('announce.departuresShown')),
      opened: '',
      notice: placeDropNotice.shown ? placeDroppedAnnouncement() : undefined,
    },
    boardKey,
    heardReasons,
    toggleMessage: () => '',
    toggleSettled: true,
    onFreshData: () => {
      const sweep = container.current?.querySelector(componentMarkSelector(ComponentMark.FreshSweepBar)) ?? undefined

      if (sweep !== undefined) {
        playMotion(sweep, MotionKind.Sweep)
      }
    },
  })

  const refresh = () => {
    if (busy) {
      return
    }

    if (banner?.retries === true) {
      setRetriedAfterAnswer(view.latestAnswerNumber())
      focus.onRetry()
    } else {
      focus.onRefresh()
    }

    view.refresh()
  }

  const backAction: StateAction = { label: t('state.action.backToBoard'), primary: true, onClick: onBack }
  const refused = view.screenState === BoardScreenState.NotActivated
  const otherActions = retriesFrom(view.screenState)
    ? [retryAction(refresh), { ...backAction, primary: false }]
    : [backAction]
  const cardActions = refused ? [] : otherActions

  return (
    <main className="board line-screen" ref={container} {...componentMarkOf(ComponentMark.Screen)}>
      <FineClock>
        <LineHeader
          title={line.title}
          identity={line}
          state={view.screenState}
          board={view.board}
          boardNow={view.now}
          onBack={onBack}
          onRefresh={refresh}
        />
        <PlaceStrip placeName={placeName} placeDropped={placeDropNotice.shown} />
        <LineBanner bannerAt={bannerAt} boardNow={view.now} busy={busy} onRetry={refresh} />
        {board === undefined || shownDepartures === undefined ? (
          <StateCard message={card ?? lineEmptyMessage(line.stopIds)} titledByHeader={true} actions={cardActions}>
            {refused ? <FirstActivationField /> : null}
          </StateCard>
        ) : (
          <LineList
            departures={shownDepartures}
            board={board}
            titleDestinationId={line.titleDestinationId}
            now={view.now}
            showsDistances={reach === Reach.FromRider}
            endsTheHour={coversTheHour(view.screenState, board, line.stopIds)}
            onRefresh={refresh}
          />
        )}
      </FineClock>
    </main>
  )
}
