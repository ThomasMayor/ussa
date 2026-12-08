import { BoardScreenState, never } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { OpenedLinkBand } from '../activation/opened-link.tsx'
import { t } from '../i18n/t.ts'
import { hiddenModesNotice } from '../modes/mode-filter.tsx'
import { hiddenLinesNotice } from '../states/hidden-lines-copy.ts'
import { isPoorAccuracy, type PositionFix } from '../position/position-source.ts'
import { numberText } from '../i18n/number.ts'
import { availableAgainAt, type FailureContext } from '../states/state-copy.ts'
import { type Banner, bannerOf } from '../states/status-banner.ts'
import { type BoardChrome, BoardKind, modesMissingFrom } from './board-chrome.ts'
import { MessageStrip } from '../ui/message-strip.tsx'
import { ScreenMessageStrip } from '../ui/screen-message.tsx'
import { PlaceBand } from '../place/place-header.tsx'
import { boardHeader } from './board-header.tsx'
import { placeDropNoticeOf, placeOfChrome } from './board-screen-rules.tsx'
import { shownAgeOf } from './data-age.tsx'
import { FailureBanner } from './failure-banner.tsx'
import { useFineNow } from './fine-clock.tsx'
import type { ShownBoard } from './use-nearby-board.ts'
import { ViewSwitch } from './view-switch.tsx'

export function boardReasonOf(state: BoardScreenState, failureContext: FailureContext | undefined): string {
  const quotaTime = state === BoardScreenState.QuotaReached ? availableAgainAt(failureContext) : ''

  return [state, String(failureContext?.deviceOnline), failureContext?.failure.code ?? '', quotaTime].join('|')
}

export function boardBannerOf(
  state: BoardScreenState,
  failureContext: FailureContext | undefined,
  generatedAt: string,
  now: number,
): Banner | undefined {
  return bannerOf(state, failureContext, shownAgeOf(generatedAt, now))
}

interface BoardNoticeProps {
  chrome: BoardChrome
  board: ShownBoard | undefined
  fix: PositionFix | undefined
  titleNamesHiddenModes: boolean
}

function nearbyNoticesOf(chrome: BoardChrome): (string | undefined)[] {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return [
        hiddenLinesNotice(chrome.hiddenLinesHere),
        chrome.modesNotKept ? t('modes.notKept') : undefined,
        chrome.viewNotKept ? t('board.viewNotKept') : undefined,
        chrome.map?.notKept === true ? t(chrome.map.shown ? 'map.notKept.shown' : 'map.notKept.hidden') : undefined,
      ]
    case BoardKind.Stop:
      return []
    default:
      return never(chrome)
  }
}

function BoardNotice({ chrome, board, fix, titleNamesHiddenModes }: BoardNoticeProps) {
  const parts = [
    titleNamesHiddenModes ? undefined : hiddenModesNotice(modesMissingFrom(chrome, board?.hiddenModes ?? [])),
    ...nearbyNoticesOf(chrome),
    fix === undefined || !isPoorAccuracy(fix)
      ? undefined
      : t('board.accuracyPoor', { meters: numberText(Math.round(fix.accuracyMeters)) }),
  ].filter((part) => part !== undefined)

  return (
    <div className="board-notice">
      {parts.length === 0 ? null : <span className="board-notice-text">{parts.join(' · ')}</span>}
    </div>
  )
}

function viewSwitchOf(chrome: BoardChrome) {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return <ViewSwitch view={chrome.boardView} onChange={chrome.onBoardViewChange} />
    case BoardKind.Stop:
      return null
    default:
      return never(chrome)
  }
}

function placeBandOf(chrome: BoardChrome, onSavePlace: (() => void) | undefined, saving: boolean) {
  const place = placeOfChrome(chrome)

  return place === undefined ? null : (
    <PlaceBand name={place.name} onBackToPosition={place.onBackToPosition} onSave={onSavePlace} saving={saving} />
  )
}

interface BoardStatusProps {
  chrome: BoardChrome
  state: BoardScreenState
  board: ShownBoard | undefined
  boardNow: number
  bannerAt: (now: number) => Banner | undefined
  fix: PositionFix | undefined
  held: boolean
  showsList: boolean
  showsSearch: boolean
  titleNamesHiddenModes: boolean
  busy: boolean
  onRefresh: () => void
  onSavePlace?: (() => void) | undefined
  savingPlace?: boolean
  mapPanel?: ComponentChildren
}

export function BoardStatus({
  chrome,
  state,
  board,
  boardNow,
  bannerAt,
  fix,
  held,
  showsList,
  showsSearch,
  titleNamesHiddenModes,
  busy,
  onRefresh,
  onSavePlace,
  savingPlace = false,
  mapPanel,
}: BoardStatusProps) {
  const now = useFineNow(boardNow)
  const banner = bannerAt(now)
  const header = boardHeader(chrome, {
    state,
    held,
    dataTime: board === undefined ? undefined : { generatedAt: board.generatedAt, now },
    viewSwitch: showsList ? viewSwitchOf(chrome) : null,
    showsSearch,
    onRefresh,
  })

  return (
    <>
      {header}
      <OpenedLinkBand />
      {placeBandOf(chrome, onSavePlace, savingPlace)}
      <ScreenMessageStrip underPlaceBand />
      {mapPanel}
      {placeDropNoticeOf(chrome).shown ? <MessageStrip text={t('place.dropped')} /> : null}
      <ScreenMessageStrip />
      {held && chrome.kind === BoardKind.Nearby ? (
        <BoardNotice chrome={chrome} board={board} fix={fix} titleNamesHiddenModes={titleNamesHiddenModes} />
      ) : null}
      {banner === undefined ? null : <FailureBanner banner={banner} busy={busy} onRetry={onRefresh} />}
    </>
  )
}
