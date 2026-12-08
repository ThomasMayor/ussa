import {
  BoardScreenState,
  type GeoPoint,
  type HiddenLine,
  hiddenLineIdsOf,
  hiddenLinesOn,
  type KnownTransportMode,
  stopsShowingOnlyHiddenLines,
  maximumNearbyStops,
  never,
  Reach,
  SearchRadius,
  widerRadiusThan,
  withoutHiddenLines,
  withoutHiddenModes,
} from '@nearby-departures/core'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { boardScreenStateOf } from '../app/board-screen-state.ts'
import { type NearbyAsker, type NearbyOrigin, NearbyOriginKind, riderOrigin } from '../favourites/favourite-answers.ts'
import { placeKeyOf } from '../place/place-in-use.ts'
import { keptPlaceBoardOf } from '../place/kept-place-board.ts'
import {
  createPositionSource,
  type GeolocationLike,
  type ObservedFix,
  PositionContinuity,
  type PositionFix,
  PositionProblem,
  type PositionSource,
} from '../position/position-source.ts'
import type { FailureContext } from '../states/state-copy.ts'
import type { ClientStorage } from '../storage/client-store.ts'
import type { KeptRadius } from './kept-radius.ts'
import { browserIsOnline, type ShownBoard, useBoardNow, useBoardQuery } from './use-board-query.ts'

export type { ShownBoard } from './use-board-query.ts'

export interface NearbyBoardOptions {
  apiClient: { nearby: NearbyAsker }
  geolocation: GeolocationLike | undefined
  storage: Pick<ClientStorage, 'read' | 'update'>
  active?: boolean
  locates?: boolean
  place?: GeoPoint | undefined
  savedPlaceId?: string | undefined
  isPlaceInUse?: () => boolean
  keptRadius?: KeptRadius | undefined
  hiddenModes?: readonly KnownTransportMode[]
  hiddenLines?: readonly HiddenLine[]
  isDeviceOnline?: () => boolean
}

export interface BoardScreenView {
  screenState: BoardScreenState
  board: ShownBoard | undefined
  answeredBoard: ShownBoard | undefined
  now: number
  reach: Reach
  fix: ObservedFix | undefined
  continuity?: PositionContinuity | undefined
  awaitsNewPosition?: boolean
  failureContext: FailureContext | undefined
  answerNumber: number
  latestAnswerNumber: () => number
  refresh: () => void
}

export interface NearbyBoardView extends BoardScreenView {
  awaitsNewPosition: boolean
  positionTurn: number
  hiddenLinesHere: HiddenLine[]
  stopsOnlyHidden: string[]
  retryPosition: (() => void) | undefined
  radius: SearchRadius
  widenRadius: (() => void) | undefined
}

function reachOf(origin: NearbyOrigin): Reach {
  switch (origin.kind) {
    case NearbyOriginKind.Rider:
      return Reach.FromRider
    case NearbyOriginKind.UnsavedPlace:
    case NearbyOriginKind.SavedPlace:
      return Reach.NotJudged
    default:
      return never(origin)
  }
}

function originOf(placed: boolean, savedPlaceId: string | undefined): NearbyOrigin {
  if (!placed) {
    return riderOrigin
  }

  return savedPlaceId === undefined
    ? { kind: NearbyOriginKind.UnsavedPlace }
    : { kind: NearbyOriginKind.SavedPlace, placeId: savedPlaceId }
}

function isSamePoint(one: GeoPoint, other: GeoPoint | undefined): boolean {
  return one.latitude === other?.latitude && one.longitude === other.longitude
}

function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      reject(new Error('The position changed before the board was asked'))
    })
  })
}

export function useNearbyBoard({
  apiClient,
  geolocation,
  storage,
  active = true,
  locates = true,
  place,
  savedPlaceId,
  isPlaceInUse = () => true,
  keptRadius,
  hiddenModes = [],
  hiddenLines = [],
  isDeviceOnline = browserIsOnline,
}: NearbyBoardOptions): NearbyBoardView {
  const [queryFix, setQueryFix] = useState<PositionFix>()
  const [fix, setFix] = useState<ObservedFix>()
  const [continuity, setContinuity] = useState<PositionContinuity>()
  const [awaitsNewPosition, setAwaitsNewPosition] = useState(false)
  const [positionTurn, setPositionTurn] = useState(0)
  const [positionProblem, setPositionProblem] = useState<PositionProblem>()
  const [positionAttempt, setPositionAttempt] = useState(0)
  const sourceRef = useRef<PositionSource | undefined>(undefined)
  const askedFixRef = useRef<PositionFix | undefined>(undefined)
  const placed = place !== undefined
  const origin = originOf(placed, savedPlaceId)
  const originKey = placed ? `place ${placeKeyOf(place)}` : 'rider'
  const point = placed ? place : queryFix
  const [widened, setWidened] = useState(() => keptRadius?.widened() ?? { originKey, radius: SearchRadius.Nearby })
  const radius = widened.originKey === originKey ? widened.radius : SearchRadius.Nearby
  const lastBoardRef = useRef<ShownBoard | undefined>(undefined)
  const lastPlaceAnswerRef = useRef<{ originKey: string; board: ShownBoard } | undefined>(undefined)
  const [restoredBoard] = useState(() => storage.read().lastBoard)
  const [boardBeforeThePlace, setBoardBeforeThePlace] = useState<ShownBoard | undefined>(undefined)
  const keptRiderBoard = boardBeforeThePlace ?? restoredBoard
  const keptPlaceBoard = useMemo(() => keptPlaceBoardOf(storage.read(), savedPlaceId), [storage, savedPlaceId])
  const keptBoard = placed ? keptPlaceBoard : keptRiderBoard

  if (widened.originKey !== originKey) {
    setWidened({ originKey, radius: SearchRadius.Nearby })
  }

  useEffect(() => {
    keptRadius?.keep(widened)
  }, [keptRadius, widened])

  const reach = reachOf(origin)

  useLayoutEffect(() => {
    if (active) {
      sourceRef.current?.boardShownAgain()
    }
  }, [active])

  async function stillAskedOnTheReturn(asked: GeoPoint, signal: AbortSignal): Promise<void> {
    const returned = sourceRef.current?.returned()
    if (returned !== undefined) {
      await returned
      signal.throwIfAborted()
    }

    if (!isSamePoint(asked, askedFixRef.current)) {
      await untilAborted(signal)
    }
  }

  const { answeredBoard, failureContext, unauthorised, answerNumber, latestAnswerNumber, refetch } = useBoardQuery({
    queryKey: ['nearby', originKey, radius, point?.latitude, point?.longitude, hiddenModes.join(',')],
    keepsAnswerOf: (previousKey) => previousKey[1] === originKey && previousKey[2] === radius,
    fetchBoard:
      point === undefined
        ? undefined
        : async (signal) => {
            if (!placed) {
              await stillAskedOnTheReturn(point, signal)
            }

            return apiClient.nearby(
              {
                latitude: point.latitude,
                longitude: point.longitude,
                radiusMeters: radius,
                maxStops: maximumNearbyStops,
                hiddenModes: [...hiddenModes],
              },
              signal,
              origin,
            )
          },
    active,
    stillWanted: () => !placed || isPlaceInUse(),
    keptBoard: () => {
      if (!placed) {
        return lastBoardRef.current ?? restoredBoard
      }

      const answered = lastPlaceAnswerRef.current

      return answered?.originKey === originKey ? answered.board : keptPlaceBoardOf(storage.read(), savedPlaceId)
    },
    onBoard: (board) => {
      if (placed) {
        lastPlaceAnswerRef.current = { originKey, board }
        return
      }

      lastBoardRef.current = board
      void storage.update((store) => ({ ...store, lastBoard: board }))
    },
    isDeviceOnline,
  })

  useEffect(() => {
    if (placed) {
      setBoardBeforeThePlace((kept) => lastBoardRef.current ?? kept)
      setQueryFix(undefined)
      setFix(undefined)
      setContinuity(undefined)
      setPositionProblem(undefined)
    }
  }, [placed])

  useEffect(() => {
    if (geolocation === undefined || unauthorised || placed) {
      return
    }

    const source = createPositionSource({
      geolocation,
      onQueryPosition: (asked) => {
        askedFixRef.current = asked
        setQueryFix(asked)
      },
      onFix: setFix,
      onProblem: (problem) => {
        askedFixRef.current = undefined
        setQueryFix(undefined)
        setFix(undefined)
        setContinuity(undefined)
        setAwaitsNewPosition(false)
        setPositionProblem(problem)
      },
      onContinuity: setContinuity,
      onAwaitsNewPosition: (awaits) => {
        setAwaitsNewPosition(awaits)
        if (!awaits) {
          setPositionTurn((turn) => turn + 1)
        }
      },
    })
    sourceRef.current = source
    return () => {
      source.stop()
      setAwaitsNewPosition(false)
      setContinuity(PositionContinuity.LastKnown)
      sourceRef.current = undefined
    }
  }, [geolocation, unauthorised, placed, positionAttempt])

  useEffect(() => {
    const source = sourceRef.current
    if (source === undefined || !locates) {
      return
    }

    const followThePage = () => {
      if (document.visibilityState === 'hidden') {
        source.pause()
      } else {
        source.resume()
      }
    }

    followThePage()
    document.addEventListener('visibilitychange', followThePage)
    return () => {
      document.removeEventListener('visibilitychange', followThePage)
      source.pause()
    }
  }, [geolocation, unauthorised, placed, positionAttempt, locates])

  const hiddenLineIds = hiddenLineIdsOf(hiddenLines)
  const answeredWithShownModes =
    answeredBoard === undefined ? undefined : withoutHiddenModes(answeredBoard, hiddenModes)
  const keptWithShownModes = keptBoard === undefined ? undefined : withoutHiddenModes(keptBoard, hiddenModes)
  const withShownModes = answeredWithShownModes ?? keptWithShownModes
  const answeredWithShownLines =
    answeredWithShownModes === undefined ? undefined : withoutHiddenLines(answeredWithShownModes, hiddenLineIds)
  const shownBoard = withShownModes === undefined ? undefined : withoutHiddenLines(withShownModes, hiddenLineIds)
  const widerRadius = widerRadiusThan(radius)
  const now = useBoardNow(shownBoard, answeredWithShownLines, reach)
  return {
    screenState: boardScreenStateOf({
      positionProblem: geolocation === undefined ? PositionProblem.NoFix : positionProblem,
      queriedPosition: point !== undefined,
      board: answeredWithShownLines,
      failure: failureContext?.failure,
      now,
      reach,
    }),
    board: shownBoard,
    answeredBoard,
    now,
    reach,
    fix: placed ? undefined : fix,
    continuity: placed ? undefined : continuity,
    awaitsNewPosition: !placed && awaitsNewPosition,
    positionTurn,
    failureContext,
    answerNumber,
    latestAnswerNumber,
    refresh: refetch,
    hiddenLinesHere: withShownModes === undefined ? [] : hiddenLinesOn(withShownModes.departures, hiddenLines, now),
    stopsOnlyHidden: withShownModes === undefined ? [] : stopsShowingOnlyHiddenLines(withShownModes, hiddenLines, now),
    radius,
    widenRadius:
      widerRadius === undefined
        ? undefined
        : () => {
            setWidened({ originKey, radius: widerRadius })
          },
    retryPosition:
      geolocation === undefined
        ? undefined
        : () => {
            setPositionProblem(undefined)
            setPositionAttempt((attempt) => attempt + 1)
          },
  }
}
