import { hiddenModesOf, never, withHiddenLine, withoutHiddenLine } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AboutScreen } from '../about/about-screen.tsx'
import { ReplaceActivationScreen } from '../activation/replace-activation-screen.tsx'
import { BoardKind, BoardScreen } from '../board/board-screen.tsx'
import type { PlaceChrome } from '../board/board-chrome.ts'
import { nearbyBoardKey, placeBoardKeyOf } from '../board/board-screen-rules.tsx'
import { useNearbyBoard } from '../board/use-nearby-board.ts'
import { withFavouriteAnswers } from '../favourites/favourite-answers.ts'
import { FavouritesProvider } from '../favourites/favourite-toggle.tsx'
import { HelpScreen } from '../help/help-screen.tsx'
import type { LineOpening } from '../line/line-opening.ts'
import { type MapChrome, mapPlacementOf } from '../map/map-chrome.ts'
import { LineScreen } from '../line/line-screen.tsx'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import type { GeolocationLike } from '../position/position-source.ts'
import { SearchScreen } from '../search/search-screen.tsx'
import { SettingsScreen } from '../settings/settings-screen.tsx'
import type { ClientStorage } from '../storage/client-store.ts'
import { placeKeyOf } from '../place/place-in-use.ts'
import { ScreenMessageProvider } from '../ui/screen-message.tsx'
import { useAnnouncer } from './announcer.tsx'
import { FavouritesScreen } from '../start/favourites-screen.tsx'
import { StartScreen } from '../start/start-screen.tsx'
import { looksForPosition } from './launch.ts'
import {
  type AppApiClient,
  type MapApi,
  answersOnScreen,
  keptFavouriteBoardOf,
  lineScreenOf,
  readsTheNearbyBoard,
  screenKeyOf,
  stopScreenOf,
} from './screen-rules.ts'
import { StopBoardScreen, StopLineScreen } from './stop-screens.tsx'
import { usePlaceActions } from './use-place-actions.ts'
import type { ScreensSession } from './use-screens-session.ts'
import type { KeptDataOutcome } from '../platform/device-store.ts'
import { BoardTiming, type Timing } from './timing.ts'
import {
  ArrivalKind,
  LineOrigin,
  type LineScreenEntry,
  type ReturnTarget,
  ReturnTargetKind,
  type ScreenHistory,
  ScreenKind,
  StartScreenWay,
} from './use-screen-history.ts'

export type { AppApiClient } from './screen-rules.ts'

export interface ActivatedScreensProps {
  history: ScreenHistory
  session: ScreensSession
  activatedHere?: boolean
  apiClient: AppApiClient
  mapApi?: MapApi | undefined
  geolocation: GeolocationLike | undefined
  storage: ClientStorage
  timing: Timing
  keepData?: (() => Promise<KeptDataOutcome>) | undefined
}

export function ActivatedScreens({
  history,
  session,
  activatedHere = false,
  apiClient: networkClient,
  mapApi,
  geolocation,
  storage,
  timing,
  keepData,
}: ActivatedScreensProps) {
  const apiClient = useMemo(() => withFavouriteAnswers(networkClient, storage), [networkClient, storage])
  const { screen, open, replace, back, openStart, backToStart } = history
  const launched = history.arrival === ArrivalKind.Initial
  const arrival = launched && activatedHere ? ArrivalKind.Opened : history.arrival
  const { place, placeDropNotice, keptMap, keptRadius, keptLists, heardReasons } = session
  const [mapPlacement] = useState(() => mapPlacementOf(window.location.search))
  const { snapshot, update, chooseShownModes, chooseBoardView, chooseMapShown } = session.store
  const { shownModes, boardView, shownModesNotKept, boardViewNotKept } = snapshot
  const { send } = useAnnouncer()
  const openSearch = (returnTo: ReturnTarget) => {
    open({ kind: ScreenKind.Search, query: '' }, returnTo)
  }

  const keepDataAskedRef = useRef(false)
  const launchBoardShown = launched
    ? (boardTiming: BoardTiming) => {
        timing.markBoard(boardTiming)

        if (boardTiming === BoardTiming.FreshBoard && !keepDataAskedRef.current) {
          keepDataAskedRef.current = true
          void keepData?.()
        }
      }
    : undefined

  const nearby = useNearbyBoard({
    apiClient,
    geolocation,
    storage,
    active: readsTheNearbyBoard(screen),
    locates: looksForPosition(screen),
    place: place.point,
    savedPlaceId: place.savedPlaceId,
    isPlaceInUse: place.isInUse,
    keptRadius,
    hiddenModes: hiddenModesOf(shownModes),
    hiddenLines: snapshot.hiddenLines,
  })
  const nearbyAnswerRef = useRef(nearby)

  useLayoutEffect(() => {
    nearbyAnswerRef.current = nearby
  }, [nearby])

  const places = usePlaceActions({
    history,
    place,
    api: mapApi,
    update,
    answerOnScreen: () => {
      const shown = nearbyAnswerRef.current

      return answersOnScreen(shown.screenState) ? shown.answeredBoard : undefined
    },
  })
  const placeChrome: PlaceChrome | undefined =
    place.point === undefined || place.name === undefined
      ? undefined
      : {
          key: placeKeyOf(place.point),
          point: place.point,
          name: place.name,
          onBackToPosition: places.backToPosition,
          onSave: places.savePlaceInUse,
        }

  const openLine = (origin: LineScreenEntry['origin']) => (opening: LineOpening) => {
    open(lineScreenOf(origin, opening), {
      kind: ReturnTargetKind.Row,
      pairs: [...opening.pairs],
      stopId: opening.rowStopId,
    })
  }

  const map: MapChrome | undefined =
    mapApi === undefined
      ? undefined
      : {
          shown: snapshot.mapShown,
          notKept: snapshot.mapShownNotKept,
          onShownChange: (shown) => {
            keptMap.forget()
            void chooseMapShown(shown)
          },
          onOpenStop: (stop) => {
            open(stopScreenOf(stop, StartScreenWay.None), { kind: ReturnTargetKind.MapMarker })
          },
          onChoosePoint: places.choosePoint,
          api: mapApi,
          kept: keptMap,
          onDrawn: timing.markMap,
          placement: mapPlacement,
        }

  const favouriteStore = useMemo(() => ({ favourites: snapshot.favourites, update }), [snapshot.favourites, update])

  return (
    <FavouritesProvider value={favouriteStore}>
      <ScreenMessageProvider screenKey={screenKeyOf(screen)}>{screenContent()}</ScreenMessageProvider>
    </FavouritesProvider>
  )

  function screenContent(): ComponentChildren {
    switch (screen.kind) {
      case ScreenKind.Board:
        return (
          <BoardScreen
            view={nearby}
            arrival={arrival}
            returnTo={screen.returnTo}
            heardReasons={heardReasons}
            keptLists={keptLists}
            chrome={{
              kind: BoardKind.Nearby,
              map,
              place: placeChrome,
              placeDropNotice,
              positionSaving: place.point === undefined ? { onSave: places.savePosition } : undefined,
              onOpenLine: openLine({ kind: LineOrigin.Nearby }),
              onStartScreen: screen.startWay === StartScreenWay.OwnControl ? openStart : backToStart,
              onSearch: openSearch,
              onRetryPosition: nearby.retryPosition,
              radius: nearby.radius,
              onWidenRadius: nearby.widenRadius,
              onBoardShown: (timing) => {
                launchBoardShown?.(timing)
              },
              boardView,
              onBoardViewChange: (view) => {
                void chooseBoardView(view).then((kept) => {
                  if (!kept) {
                    send(announce(t('board.viewNotKept')))
                  }
                })
              },
              viewNotKept: boardViewNotKept,
              modesNotKept: shownModesNotKept,
              shownModes,
              onShownModesChange: (change) => {
                void chooseShownModes(change)
              },
              hiddenLinesHere: nearby.hiddenLinesHere,
              stopsOnlyHidden: nearby.stopsOnlyHidden,
              onHideLine: (line) =>
                update((store) => ({ ...store, hiddenLines: withHiddenLine(store.hiddenLines, line) })),
              onShowLines: (lines) =>
                update((store) => ({
                  ...store,
                  hiddenLines: lines.reduce((shown, line) => withoutHiddenLine(shown, line), store.hiddenLines),
                })),
            }}
          />
        )
      case ScreenKind.Search:
        return (
          <SearchScreen
            apiClient={apiClient}
            query={screen.query}
            onQueryChange={(query) => {
              replace({ kind: ScreenKind.Search, query })
            }}
            onBack={back}
            arrival={arrival}
            returnTo={screen.returnTo}
            position={placeChrome?.point ?? nearby.fix}
            positionTurn={nearby.positionTurn}
            onPick={(stop) => {
              open(stopScreenOf(stop, StartScreenWay.None), { kind: ReturnTargetKind.Result, stopId: stop.id })
            }}
          />
        )
      case ScreenKind.Stop:
        return (
          <StopBoardScreen
            key={screen.stopId}
            apiClient={apiClient}
            stop={screen}
            restoredBoard={keptFavouriteBoardOf(storage.read(), screen.stopId)}
            onBack={back}
            onBackToStart={backToStart}
            onStartScreen={openStart}
            onSearch={openSearch}
            onBoardShown={launchBoardShown}
            onOpenLine={openLine({ kind: LineOrigin.Stop, stopId: screen.stopId })}
            arrival={arrival}
            heardReasons={heardReasons}
            keptLists={keptLists}
          />
        )
      case ScreenKind.Settings:
        return (
          <SettingsScreen
            shownModes={shownModes}
            onShownModesChange={chooseShownModes}
            hiddenLines={snapshot.hiddenLines}
            onShowLine={(line) =>
              update((store) => ({ ...store, hiddenLines: withoutHiddenLine(store.hiddenLines, line) }))
            }
            onReplaceActivation={() => {
              open({ kind: ScreenKind.ReplaceActivation }, { kind: ReturnTargetKind.ReplaceActivation })
            }}
            onBack={back}
            arrival={arrival}
            returnTo={screen.returnTo}
          />
        )
      case ScreenKind.Start:
        return (
          <StartScreen
            arrival={arrival}
            returnTo={screen.returnTo}
            onNearby={() => {
              place.backToPosition()
              open({ kind: ScreenKind.Board }, { kind: ReturnTargetKind.NearbyChoice })
            }}
            onOpen={(entry) => {
              places.openEntry(entry, StartScreenWay.Back)
            }}
            onSearch={openSearch}
          />
        )
      case ScreenKind.Favourites:
        return (
          <FavouritesScreen
            arrival={arrival}
            returnTo={screen.returnTo}
            onBack={back}
            onOpen={(entry) => {
              places.openEntry(entry, StartScreenWay.OwnControl)
            }}
            onSearch={openSearch}
          />
        )
      case ScreenKind.Help:
        return <HelpScreen onBack={back} arrival={arrival} returnTo={screen.returnTo} />
      case ScreenKind.About:
        return <AboutScreen onBack={back} arrival={arrival} returnTo={screen.returnTo} />
      case ScreenKind.Line:
        return lineContent(screen)
      case ScreenKind.ReplaceActivation:
        return <ReplaceActivationScreen onBack={back} arrival={arrival} returnTo={screen.returnTo} />
      default:
        return never(screen)
    }
  }

  function lineContent(line: LineScreenEntry): ComponentChildren {
    switch (line.origin.kind) {
      case LineOrigin.Nearby:
        return (
          <LineScreen
            view={nearby}
            line={line}
            reach={nearby.reach}
            placeName={placeChrome?.name}
            placeDropNotice={placeDropNotice}
            arrival={arrival}
            returnTo={line.returnTo}
            boardKey={placeChrome === undefined ? nearbyBoardKey : placeBoardKeyOf(placeChrome.key)}
            heardReasons={heardReasons}
            onBack={back}
          />
        )
      case LineOrigin.Stop:
        return (
          <StopLineScreen
            key={line.origin.stopId}
            apiClient={apiClient}
            line={line}
            stopId={line.origin.stopId}
            restoredBoard={keptFavouriteBoardOf(storage.read(), line.origin.stopId)}
            onBack={back}
            arrival={arrival}
            heardReasons={heardReasons}
          />
        )
      default:
        return never(line.origin)
    }
  }
}
