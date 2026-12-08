import { BoardScreenState, isFavourite, never } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { type ReturnTarget, ReturnTargetKind, StartScreenWay } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { FavouriteToggle, useFavourites } from '../favourites/favourite-toggle.tsx'
import { MenuControl } from '../menu/app-menu.tsx'
import { StateIcon } from '../states/state-copy.ts'
import { BackIcon, HomeIcon, SearchIcon, StateIconImage } from '../ui/icons.tsx'
import { type BoardChrome, BoardKind, type NearbyChrome, type StopChrome } from './board-chrome.ts'
import { DataAge, dataAgeReadingOf, dataAgeStatus } from './data-age.tsx'
import { stopDisplayName, stopLocality } from './stop-name.ts'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'

export interface DataTime {
  generatedAt: string
  now: number
}

export interface HeaderParts {
  state: BoardScreenState
  held: boolean
  dataTime: DataTime | undefined
  viewSwitch: ComponentChildren
  showsSearch: boolean
  onRefresh: () => void
}

export function HeaderSearch({
  focusMark,
  returnTarget,
  onSearch,
}: {
  focusMark: FocusMark
  returnTarget: ReturnTarget
  onSearch: (returnTo: ReturnTarget) => void
}) {
  return (
    <button
      type="button"
      className="icon-button header-search"
      aria-label={t('search.placeholder')}
      {...focusMarkOf(focusMark)}
      onClick={() => {
        onSearch(returnTarget)
      }}
    >
      <SearchIcon size={24} />
    </button>
  )
}

function HomeControl({ onStartScreen, className }: { onStartScreen: () => void; className: string }) {
  return (
    <button type="button" className={className} aria-label={t('start.title')} onClick={onStartScreen}>
      <HomeIcon size={24} />
    </button>
  )
}

export function Brand() {
  return (
    <span className="brand">
      <StateIconImage icon={StateIcon.Live} size={20} className="brand-icon" />
      <span className="brand-name">{t('app.name')}</span>
    </span>
  )
}

export function BrandHeader({ lead, children }: { lead?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <header className="board-header brand-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
      {lead}
      <Brand />
      {children}
      <MenuControl />
    </header>
  )
}

function nearbyHeader(chrome: NearbyChrome, parts: HeaderParts) {
  const search = parts.showsSearch ? (
    <HeaderSearch
      focusMark={FocusMark.HeaderSearch}
      returnTarget={{ kind: ReturnTargetKind.HeaderSearch }}
      onSearch={chrome.onSearch}
    />
  ) : null

  const home = <HomeControl onStartScreen={chrome.onStartScreen} className="icon-button home-lead" />

  if (!parts.held || parts.dataTime === undefined) {
    return <BrandHeader lead={home}>{search}</BrandHeader>
  }

  return (
    <header className="board-header nearby-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
      {home}
      <DataAge
        generatedAt={parts.dataTime.generatedAt}
        now={parts.dataTime.now}
        state={parts.state}
        onRefresh={parts.onRefresh}
      />
      {parts.viewSwitch}
      {search}
      <MenuControl />
    </header>
  )
}

function stopStatusOf(parts: HeaderParts): string | undefined {
  if (parts.state === BoardScreenState.StopNotFound) {
    return t('board.stopNotFoundShort')
  }

  return parts.dataTime === undefined
    ? undefined
    : dataAgeStatus(dataAgeReadingOf(parts.dataTime.generatedAt, parts.dataTime.now, parts.state))
}

function stopSubOf(locality: string | undefined, status: string | undefined): string | undefined {
  if (locality === undefined || status === undefined) {
    return locality ?? status
  }

  return t('board.stopSub', { locality, status })
}

function StopStatus({ sub, refreshes, onRefresh }: { sub: string; refreshes: boolean; onRefresh: () => void }) {
  if (!refreshes) {
    return <span className="stop-status">{sub}</span>
  }

  return (
    <button type="button" className="stop-refresh" aria-label={t('board.refresh', { status: sub })} onClick={onRefresh}>
      <span className="stop-status">{sub}</span>
    </button>
  )
}

function StopLead({ chrome }: { chrome: StopChrome }) {
  switch (chrome.startWay) {
    case StartScreenWay.Back:
      return <HomeControl onStartScreen={chrome.onBackToStart} className="icon-button home-lead" />
    case StartScreenWay.OwnControl:
    case StartScreenWay.None:
      return (
        <button type="button" className="icon-button back-button" aria-label={t('board.back')} onClick={chrome.onBack}>
          <BackIcon size={24} />
        </button>
      )
    default:
      return never(chrome.startWay)
  }
}

function StopOwnHome({ chrome }: { chrome: StopChrome }) {
  switch (chrome.startWay) {
    case StartScreenWay.OwnControl:
      return <HomeControl onStartScreen={chrome.onStartScreen} className="icon-button home-control" />
    case StartScreenWay.Back:
    case StartScreenWay.None:
      return null
    default:
      return never(chrome.startWay)
  }
}

function StopHeader({ chrome, parts }: { chrome: StopChrome; parts: HeaderParts }) {
  const favourites = useFavourites()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const offersFavourite = parts.state !== BoardScreenState.StopNotFound || isFavourite(favourites, chrome.stopId)
  const status = stopStatusOf(parts)
  const sub = stopSubOf(stopLocality(chrome.stopName), status)
  const refreshes = status !== undefined && parts.state !== BoardScreenState.StopNotFound

  return (
    <header className="board-header stop-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
      <StopLead chrome={chrome} />
      <div className="stop-title">
        <h1 className="stop-title-name" tabIndex={-1} {...focusMarkOf(FocusMark.Heading)} ref={headingRef}>
          {stopDisplayName(chrome.stopName)}
        </h1>
        {sub === undefined ? null : <StopStatus sub={sub} refreshes={refreshes} onRefresh={parts.onRefresh} />}
      </div>
      <StopOwnHome chrome={chrome} />
      {offersFavourite ? (
        <FavouriteToggle
          stop={chrome.favourite}
          onMarked={chrome.onMarked}
          onUnmarked={
            parts.state === BoardScreenState.StopNotFound
              ? () => {
                  headingRef.current?.focus()
                }
              : undefined
          }
        />
      ) : null}
      {parts.showsSearch ? (
        <HeaderSearch
          focusMark={FocusMark.StopSearch}
          returnTarget={{ kind: ReturnTargetKind.StopSearch }}
          onSearch={chrome.onSearch}
        />
      ) : null}
      <MenuControl />
    </header>
  )
}

export function boardHeader(chrome: BoardChrome, parts: HeaderParts): ComponentChildren {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return nearbyHeader(chrome, parts)
    case BoardKind.Stop:
      return <StopHeader chrome={chrome} parts={parts} />
    default:
      return never(chrome)
  }
}
