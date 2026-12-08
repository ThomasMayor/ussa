import { BoardScreenState } from '@nearby-departures/core'
import { useRef, useState } from 'preact/hooks'
import { FirstActivationField } from '../activation/activation-field.tsx'
import { useOpenedLinkNote } from '../activation/opened-link.tsx'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from '../app/use-screen-history.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { Layout } from '../layout/layout.ts'
import { loadingMessage, TitleForm } from '../states/state-copy.ts'
import { type StateAction, StateCard } from '../states/state-message.tsx'
import type { Banner } from '../states/status-banner.ts'
import { type BoardChrome, BoardKind, hiddenModesOfChrome, modesMissingFrom } from './board-chrome.ts'
import { BoardList, type KeptList, type LineHiding } from './board-list.tsx'
import { useAnnouncer } from '../app/announcer.tsx'
import { useScreenMessages } from '../ui/screen-message.tsx'
import {
  allLinesHiddenMessage,
  lineHiddenAnnouncement,
  lineHideRefusal,
  linesShowRefusal,
  linesShownAnnouncement,
} from '../states/hidden-lines-copy.ts'
import { useMenuSavePosition } from '../menu/app-menu.tsx'
import { usePlaceDropSeenAtTheNextTap } from '../place/place-drop-notice.tsx'
import { SavePositionShortcut, useSavePosition } from '../place/save-current-position.tsx'
import type { PlaceNotice } from '../place/save-place.ts'
import { MapControl, MapPanel, MapPanelPhase, mapPanelMoves, useMapPanelPhase } from '../map/map-panel.tsx'
import { useMapRoom, useTapsHeldAfterMove } from '../map/map-room.ts'
import {
  boardClassOf,
  boardHasAnswered,
  boardKeyOf,
  BoardShownMark,
  boardViewOf,
  cardActionsOf,
  hiddenLinesHereOf,
  mapChromeOf,
  mapOriginOfBoard,
  messageOf,
  namesAllLinesHidden,
  placeDropNoticeOf,
  placeOfChrome,
  savePositionOfferOfBoard,
  screenCopyOf,
  showsBoard,
  toggleMessageOf,
  wayOutsOf,
  withShownModesChange,
} from './board-screen-rules.tsx'
import { boardBannerOf, boardReasonOf, BoardStatus } from './board-status.tsx'
import { FineClock } from './fine-clock.tsx'
import { MotionKind, playMotion } from './motion.ts'
import { holdsBoardHeader, showsHeaderSearch } from './board-header-rules.ts'
import type { BoardScreenView } from './use-nearby-board.ts'
import { ScreenBody, useScreenFocus } from './use-screen-focus.ts'
import { ComponentMark, componentMarkOf, componentMarkSelector } from '../ui/dom-marks.ts'

export { type BoardChrome, BoardKind } from './board-chrome.ts'

interface BoardScreenProps {
  view: BoardScreenView
  chrome: BoardChrome
  arrival?: ArrivalKind
  returnTo?: ReturnTarget | undefined
  heardReasons?: Map<string, string>
  keptLists?: Map<string, KeptList>
}

export function BoardScreen({
  view,
  chrome,
  arrival = ArrivalKind.Initial,
  returnTo,
  heardReasons,
  keptLists,
}: BoardScreenProps) {
  const container = useRef<HTMLElement>(null)
  const { message: screenMessage, show } = useScreenMessages()
  const { send } = useAnnouncer()
  const openedLinkNote = useOpenedLinkNote()
  const [retriedAfterAnswer, setRetriedAfterAnswer] = useState<number | undefined>(undefined)
  const placeDropNotice = placeDropNoticeOf(chrome)
  usePlaceDropSeenAtTheNextTap(placeDropNotice)
  const board = showsBoard(view.screenState) ? view.board : undefined
  const wayOuts = wayOutsOf(board, view.now, view.reach)
  const showsList = board !== undefined && wayOuts.length > 0
  const busy = retriedAfterAnswer === view.answerNumber && view.screenState !== BoardScreenState.LocationDenied
  const cardState = busy ? BoardScreenState.Loading : view.screenState
  const linesHere = hiddenLinesHereOf(chrome)
  const allLinesHidden = !showsList && namesAllLinesHidden(cardState) && linesHere.length > 0
  const card = showsList
    ? undefined
    : allLinesHidden
      ? allLinesHiddenMessage(linesHere)
      : messageOf(cardState, view, chrome)
  const bannerAt = (now: number): Banner | undefined =>
    board === undefined || !showsList
      ? undefined
      : boardBannerOf(view.screenState, view.failureContext, board.generatedAt, Math.max(now, view.now))
  const banner = bannerAt(view.now)
  const answerHiddenModes = view.board?.hiddenModes ?? []
  const missingModes = modesMissingFrom(chrome, answerHiddenModes)
  const answerCoversChoice = answerHiddenModes.every((mode) => hiddenModesOfChrome(chrome).includes(mode))
  const snapshot = {
    state: view.screenState,
    body: showsList ? ScreenBody.List : ScreenBody.Card,
    title: card?.title ?? '',
    text: card?.text ?? '',
    reason: boardReasonOf(view.screenState, view.failureContext),
    dataAt: view.board?.generatedAt ?? '',
    answerNumber: view.answerNumber,
  }
  const reasonMessageAt = (now: number): string => {
    const shownBanner = bannerAt(now)

    return shownBanner === undefined ? '' : announce(shownBanner.text)
  }

  const [saving, setSaving] = useState(false)
  const tellOnce = (saved: Promise<PlaceNotice | undefined>) => {
    setSaving(true)
    void saved
      .then((notice) => {
        if (notice !== undefined) {
          show(notice.message)
          send(notice.spoken)
        }
      })
      .finally(() => {
        setSaving(false)
      })
  }

  const place = placeOfChrome(chrome)
  const savePosition = useSavePosition(savePositionOfferOfBoard(chrome, cardState, showsList, view, saving, tellOnce))
  useMenuSavePosition(savePosition?.startFromElsewhere)
  const savePositionShortcut = savePosition === undefined ? null : <SavePositionShortcut control={savePosition} />
  const map = mapChromeOf(chrome, view.screenState)
  const mapPhase = useMapPanelPhase(map?.shown === true)
  const wantsPanel = map !== undefined && mapPhase !== MapPanelPhase.Hidden
  const mapRoom = useMapRoom(
    container,
    wantsPanel,
    [
      cardState,
      showsList,
      boardViewOf(chrome),
      view.now,
      view.answerNumber,
      place?.name,
      placeDropNotice.shown,
      screenMessage?.text,
      openedLinkNote?.text,
      savePosition?.confirming,
    ].join(' '),
  )
  const holdTaps = useTapsHeldAfterMove({
    mapShown: map?.shown === true,
    panelMoving: mapPanelMoves(mapPhase),
    panelHeight: mapRoom.height,
  })
  const boardKey = boardKeyOf(chrome)
  const keptList =
    arrival === ArrivalKind.Returned && returnTo?.kind === ReturnTargetKind.Row ? keptLists?.get(boardKey) : undefined
  const focus = useScreenFocus({
    container,
    arrival: arrival === ArrivalKind.Initial && place !== undefined ? ArrivalKind.Opened : arrival,
    returnTo,
    snapshot,
    reasonMessageAt,
    copy: screenCopyOf(chrome, card, returnTo),
    boardKey,
    heardReasons,
    toggleMessage: () => toggleMessageOf(chrome, card),
    toggleSettled: showsList || answerCoversChoice,
    onFreshData: () => {
      const sweep = container.current?.querySelector(componentMarkSelector(ComponentMark.FreshSweepBar)) ?? undefined
      if (sweep !== undefined) {
        playMotion(sweep, MotionKind.Sweep)
      }
    },
  })
  const shownChrome = withShownModesChange(chrome, focus.onToggle)
  const retryWith = (onAsked: () => void) => {
    setRetriedAfterAnswer(view.latestAnswerNumber())
    onAsked()
    view.refresh()
  }

  const refresh = () => {
    if (busy) {
      return
    }

    if (banner?.retries === true) {
      retryWith(focus.onRetry)
      return
    }

    focus.onRefresh()
    view.refresh()
  }

  const retryCard = () => {
    if (!busy) {
      retryWith(focus.onRefresh)
    }
  }

  const refuse = (text: string) => {
    show({ text, subject: 'hiddenLines' })
    send(announce(text))
  }

  const hiding: LineHiding | undefined =
    chrome.kind === BoardKind.Nearby
      ? {
          stopsOnlyHidden: chrome.stopsOnlyHidden,
          onHideLine: (line) =>
            chrome.onHideLine(line).then((kept) => {
              if (kept) {
                focus.onLocalChange(() => lineHiddenAnnouncement(line))
              } else {
                refuse(lineHideRefusal(line))
              }

              return kept
            }),
        }
      : undefined
  const showLinesAction: StateAction | undefined =
    chrome.kind === BoardKind.Nearby && allLinesHidden
      ? {
          label: t('state.action.showLines'),
          primary: true,
          onClick: () => {
            void chrome.onShowLines(linesHere).then((kept) => {
              if (kept) {
                focus.onLocalChange(() => linesShownAnnouncement(linesHere))
              } else {
                refuse(linesShowRefusal(linesHere))
              }
            })
          },
        }
      : undefined
  const actions =
    showLinesAction !== undefined
      ? [showLinesAction]
      : card === undefined
        ? []
        : cardActionsOf(shownChrome, cardState, retryCard, missingModes)
  const headerActions =
    showLinesAction !== undefined
      ? [showLinesAction]
      : card === undefined
        ? []
        : cardActionsOf(shownChrome, view.screenState, retryCard, missingModes)

  const mapPanel =
    map === undefined || !wantsPanel ? null : (
      <MapPanel
        chrome={map}
        phase={mapPhase}
        ready={boardHasAnswered(view.screenState)}
        origin={mapOriginOfBoard(view.screenState, view, place?.point)}
        hiddenModes={hiddenModesOfChrome(chrome)}
        boardStopIds={(view.board?.stops ?? []).map(({ id }) => id)}
        offline={view.screenState === BoardScreenState.Offline}
        room={mapRoom}
      />
    )

  return (
    <main
      className={boardClassOf(map, wantsPanel ? mapRoom.layout : Layout.Stacked)}
      ref={container}
      onClickCapture={holdTaps}
      {...componentMarkOf(ComponentMark.Screen)}
    >
      <FineClock>
        <BoardStatus
          chrome={shownChrome}
          state={view.screenState}
          board={view.board}
          boardNow={view.now}
          bannerAt={bannerAt}
          fix={view.fix}
          held={holdsBoardHeader(chrome, view.board, showsList, view.screenState)}
          showsList={showsList}
          showsSearch={showsHeaderSearch(chrome, view.screenState, showsList, headerActions)}
          titleNamesHiddenModes={card?.modesTitle?.form === TitleForm.Hidden}
          busy={busy}
          onRefresh={refresh}
          onSavePlace={
            place?.onSave === undefined
              ? undefined
              : () => {
                  if (!saving && place.onSave !== undefined) {
                    tellOnce(place.onSave())
                  }
                }
          }
          savingPlace={saving}
          mapPanel={mapPanel}
        />
        {board === undefined || card !== undefined ? (
          <StateCard
            message={card ?? loadingMessage()}
            titledByHeader={chrome.kind === BoardKind.Stop || place !== undefined}
            actions={actions}
          >
            {cardState === BoardScreenState.NotActivated ? <FirstActivationField /> : savePositionShortcut}
          </StateCard>
        ) : (
          <>
            <BoardShownMark chrome={chrome} state={view.screenState} />
            <BoardList
              key={boardKey}
              board={board}
              boardView={boardViewOf(chrome)}
              showStopName={chrome.kind === BoardKind.Nearby}
              wayOuts={wayOuts}
              now={view.now}
              reach={view.reach}
              hiding={hiding}
              onRefresh={refresh}
              onOpenLine={chrome.onOpenLine}
              kept={keptList}
              onKeep={(kept) => {
                keptLists?.set(boardKey, kept)
              }}
              end={savePositionShortcut}
            />
          </>
        )}
        {map === undefined ? null : <MapControl chrome={map} />}
      </FineClock>
    </main>
  )
}
