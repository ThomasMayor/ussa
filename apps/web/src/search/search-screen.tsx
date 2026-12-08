import {
  BoardScreenState,
  type GeoPoint,
  maximumSearchQueryLength,
  minimumSearchQueryLength,
  type Stop,
  never,
} from '@nearby-departures/core'
import { skipToken, useQuery } from '@tanstack/react-query'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useAccess } from '../activation/access-context.ts'
import { FirstActivationField } from '../activation/activation-field.tsx'
import { type ApiClient, type ApiFailure, ApiOutcome, type ApiResult } from '../api/api-client.ts'
import { useAnnouncer } from '../app/announcer.tsx'
import { returnTargetElement } from '../app/return-target.ts'
import { ArrivalKind, type ReturnTarget } from '../app/use-screen-history.ts'
import { MenuControl } from '../menu/app-menu.tsx'
import { StopModes, StopModesPlace } from '../board/stop-modes.tsx'
import { stopDisplayName, stopLocality } from '../board/stop-name.ts'
import { FavouriteToggle } from '../favourites/favourite-toggle.tsx'
import { announce } from '../i18n/announce.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { searchAnnouncementOf, searchFailureOf, searchNoResultOf } from '../states/state-copy.ts'
import { StateCard } from '../states/state-message.tsx'
import { BackIcon } from '../ui/icons.tsx'
import { ScreenMessageStrip } from '../ui/screen-message.tsx'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkSelector } from '../ui/dom-marks.ts'

export interface SearchScreenProps {
  apiClient: Pick<ApiClient, 'searchStops'>
  query: string
  onQueryChange: (query: string) => void
  onBack: () => void
  onPick: (stop: Stop) => void
  arrival?: ArrivalKind
  returnTo?: ReturnTarget | undefined
  position?: GeoPoint | undefined
  positionTurn?: number
}

interface RefusedSearch {
  searched: string
  answer: ApiFailure
  failedAt: number
}

const typingPauseMilliseconds = 600

function focusOn(element: HTMLElement | null): void {
  element?.focus()
}

export function SearchResult({ stop, onPick }: { stop: Stop; onPick: (stop: Stop) => void }) {
  const locality = stopLocality(stop.name)

  return (
    <li className="search-result-item">
      <button
        type="button"
        className="search-result"
        data-stop-id={stop.id}
        onClick={() => {
          onPick(stop)
        }}
      >
        <span className="search-result-text">
          <span className="search-result-name">{stopDisplayName(stop.name)}</span>
          {locality === undefined ? null : <span className="search-result-locality">{locality}</span>}
        </span>
        <StopModes modes={stop.modes} place={StopModesPlace.SearchResult} />
      </button>
      <FavouriteToggle stop={stop} className="favourite-toggle-row" />
    </li>
  )
}

function refusalOf<Value>(result: ApiResult<Value> | undefined): ApiFailure | undefined {
  return result?.outcome === ApiOutcome.Failed && result.state === BoardScreenState.NotActivated ? result : undefined
}

function usePausedQuery(query: string): string {
  const [paused, setPaused] = useState(query)

  useEffect(() => {
    const timer = setTimeout(() => {
      setPaused(query)
    }, typingPauseMilliseconds)

    return () => {
      clearTimeout(timer)
    }
  }, [query])

  return paused
}

export function SearchScreen({
  apiClient,
  query,
  onQueryChange,
  onBack,
  onPick,
  arrival = ArrivalKind.Initial,
  returnTo,
  position,
  positionTurn = 0,
}: SearchScreenProps) {
  const { send } = useAnnouncer()
  const mainRef = useRef<HTMLElement>(null)
  const fieldRef = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const arrivedWith = useRef({ arrival, returnTo, query })
  const searched = query.trim()
  const asks = searched.length >= minimumSearchQueryLength
  const pausedQuery = usePausedQuery(searched)
  const access = useAccess()
  const [lastRefused, setLastRefused] = useState<RefusedSearch | undefined>(undefined)
  const refused = lastRefused?.searched === searched ? lastRefused : undefined
  const search = useQuery({
    queryKey: ['stop-search', searched, position === undefined, positionTurn],
    queryFn:
      asks && refused === undefined ? ({ signal }) => apiClient.searchStops(searched, position, signal) : skipToken,
    networkMode: 'always',
    retry: false,
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === searched ? previous : undefined),
  })

  const answer = refused?.answer ?? (asks ? search.data : undefined)
  const settled = search.isFetching ? undefined : answer
  const newRefusal = refused === undefined ? refusalOf(settled) : undefined

  if (newRefusal !== undefined) {
    setLastRefused({ searched, answer: newRefusal, failedAt: search.dataUpdatedAt })
  }

  const stops = answer?.outcome === ApiOutcome.Ok ? answer.value.stops : []
  const failure =
    settled?.outcome === ApiOutcome.Failed
      ? searchFailureOf({
          failure: settled,
          failedAt: refused?.failedAt ?? search.dataUpdatedAt,
          deviceOnline: navigator.onLine,
        })
      : undefined
  const card = settled?.outcome === ApiOutcome.Ok && stops.length === 0 ? searchNoResultOf() : failure
  const announcement = searchAnnouncementOf(settled?.outcome === ApiOutcome.Ok ? stops.length : undefined, failure)
  const lastSentRef = useRef(announcement)
  const retriedQueryRef = useRef<string | undefined>(undefined)
  const typedRef = useRef(false)
  const shownRefusalRef = useRef<RefusedSearch | undefined>(undefined)

  useLayoutEffect(() => {
    const arrived = arrivedWith.current
    const main = mainRef.current
    const opener = main === null ? null : returnTargetElement(main, arrived.returnTo)

    switch (arrived.arrival) {
      case ArrivalKind.Initial:
        if (arrived.query === '') {
          fieldRef.current?.focus()
        }

        return
      case ArrivalKind.Opened:
      case ArrivalKind.Returned:
        focusOn(opener ?? fieldRef.current)
        send(announce(t('announce.searchOpen')))
        return
      default:
        return never(arrived.arrival)
    }
  }, [send])

  useEffect(() => {
    if (searched !== arrivedWith.current.query.trim()) {
      typedRef.current = true
    }

    const retried = retriedQueryRef.current === searched

    if (announcement === '') {
      if (retried) {
        lastSentRef.current = ''
      }

      return
    }

    if (retried && announcement !== lastSentRef.current) {
      retriedQueryRef.current = undefined
    } else if (!typedRef.current && failure === undefined) {
      lastSentRef.current = announcement
      return
    } else if (pausedQuery !== searched || announcement === lastSentRef.current) {
      return
    }

    lastSentRef.current = announcement
    send(announcement)
  }, [announcement, failure, pausedQuery, searched, send])

  useLayoutEffect(() => {
    const active = document.activeElement
    const focusLost = active === null || active === document.body
    const refusedAgain =
      refused !== shownRefusalRef.current && retriedQueryRef.current === searched && active === fieldRef.current
    shownRefusalRef.current = refused

    if (failure === undefined) {
      return
    }

    if (refused === undefined) {
      if (focusLost) {
        fieldRef.current?.focus()
      }

      return
    }

    if (focusLost || refusedAgain) {
      focusOn(mainRef.current?.querySelector<HTMLElement>(focusMarkSelector(FocusMark.Title)) ?? null)
    }
  }, [failure, refused, searched])

  useEffect(
    () =>
      access.onChange(() => {
        setLastRefused(undefined)
      }),
    [access],
  )

  const retry = () => {
    const retried = announce(t('announce.searchRetry'))
    fieldRef.current?.focus()
    retriedQueryRef.current = searched
    lastSentRef.current = retried
    send(retried)
    void search.refetch()
  }

  const searchAgainOnceActivated = () => {
    fieldRef.current?.focus()
    retriedQueryRef.current = searched
  }

  return (
    <main className="search-screen" ref={mainRef} {...componentMarkOf(ComponentMark.Screen)}>
      <header className="board-header search-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
        <button type="button" className="icon-button back-button" aria-label={t('board.back')} onClick={onBack}>
          <BackIcon size={24} />
        </button>
        <form
          role="search"
          className="search-form"
          onSubmit={(event) => {
            event.preventDefault()
            fieldRef.current?.blur()
          }}
        >
          <input
            ref={fieldRef}
            className="search-field"
            type="search"
            value={query}
            maxLength={maximumSearchQueryLength}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            aria-describedby={asks ? undefined : hintId}
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck={false}
            enterkeyhint="search"
            onInput={(event) => {
              onQueryChange(event.currentTarget.value)
            }}
          />
        </form>
        <MenuControl />
      </header>
      <ScreenMessageStrip />
      {asks ? null : (
        <p className="search-hint" id={hintId}>
          {t('search.hint', { n: numberText(minimumSearchQueryLength) })}
        </p>
      )}
      <div className="search-list">
        <ul className="search-results" aria-label={t('search.results')}>
          {stops.map((stop) => (
            <SearchResult key={stop.id} stop={stop} onPick={onPick} />
          ))}
        </ul>
      </div>
      {card === undefined ? null : (
        <StateCard
          message={card}
          actions={
            failure === undefined || refused !== undefined
              ? []
              : [{ label: t('state.action.retry'), primary: true, onClick: retry }]
          }
        >
          {refused === undefined ? null : <FirstActivationField onActivate={searchAgainOnceActivated} />}
        </StateCard>
      )}
    </main>
  )
}
