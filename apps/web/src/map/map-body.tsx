import { type GeoPoint, type KnownTransportMode, never } from '@nearby-departures/core'
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'
import { FollowingIcon, LocateIcon, PinIcon } from '../ui/icons.tsx'
import { mapQuietAfterPillMilliseconds, pillQuietMilliseconds } from './choose-point.ts'
import { FollowState } from './follow-state.ts'
import type { MapChrome } from './map-chrome.ts'
import { initialMapLoadState, MapLoadEvent, MapLoadKind, mapLoadKindOf, mapLoadStateAfter } from './map-load-state.ts'
import { type MapOrigin, MapOriginKind } from './map-origin.ts'
import { MapLoadingLook, movesWithoutMotion, outOfReach } from './map-panel.tsx'
import { holdTapsFor, rootEmPixels } from './map-room.ts'
import { MapStopsKind } from './map-stops-query.ts'
import type { MapView, MapViewInputs, openMapView } from './map-view.ts'
import { MapMarkerKind } from './marker-kinds.ts'
import { LastKnownRing, MarkerShape } from './marker-shapes.tsx'

export interface MapBodyProps {
  chrome: MapChrome
  origin: MapOrigin
  hiddenModes: readonly KnownTransportMode[]
  boardStopIds: readonly string[]
  hasRoom: boolean
  openView: typeof openMapView
  onCannotDraw: () => void
}

function stopsChipOf(kind: MapStopsKind, atStreetLevel: boolean): string | undefined {
  if (!atStreetLevel) {
    return t('map.zoomHint')
  }

  switch (kind) {
    case MapStopsKind.Loading:
      return t('map.stopsLoading')
    case MapStopsKind.Failed:
      return t('map.stopsUnavailable')
    case MapStopsKind.Idle:
    case MapStopsKind.Loaded:
      return undefined
    default:
      return never(kind)
  }
}

function spotOf(mark: HTMLElement | null, canvas: HTMLElement | null): { x: number; y: number } | undefined {
  const markBox = mark?.getBoundingClientRect()
  const canvasBox = canvas?.getBoundingClientRect()

  if (markBox === undefined || canvasBox === undefined || markBox.width === 0) {
    return undefined
  }

  return {
    x: markBox.left + markBox.width / 2 - canvasBox.left,
    y: markBox.top + markBox.height / 2 - canvasBox.top,
  }
}

enum AimPhase {
  Away = 'Away',
  Offered = 'Offered',
  Leaving = 'Leaving',
}

function aimPhaseOf(offered: GeoPoint | undefined, lastOffered: GeoPoint | undefined): AimPhase {
  if (offered !== undefined) {
    return AimPhase.Offered
  }

  return lastOffered === undefined ? AimPhase.Away : AimPhase.Leaving
}

function aimClassOf(phase: AimPhase): string {
  switch (phase) {
    case AimPhase.Offered:
      return 'map-aim-mark'
    case AimPhase.Leaving:
    case AimPhase.Away:
      return 'map-aim-mark map-aim-mark-away'
    default:
      return never(phase)
  }
}

function pillClassOf(phase: AimPhase): string {
  switch (phase) {
    case AimPhase.Offered:
      return 'map-pill'
    case AimPhase.Leaving:
      return 'map-pill map-pill-away map-pill-left'
    case AimPhase.Away:
      return 'map-pill map-pill-away'
    default:
      return never(phase)
  }
}

interface ReturnControlProps {
  origin: MapOrigin
  follow: FollowState | undefined
  onReturn: () => void
}

function ReturnControl({ origin, follow, onReturn }: ReturnControlProps) {
  switch (origin.kind) {
    case MapOriginKind.Rider:
      return (
        <button type="button" className="map-return" {...outOfReach} onClick={onReturn}>
          {follow === FollowState.Following ? (
            <span className="map-return-lamp">
              <FollowingIcon size={23} />
            </span>
          ) : (
            <LocateIcon size={23} />
          )}
        </button>
      )
    case MapOriginKind.Place:
      return (
        <button type="button" className="map-return map-return-place" {...outOfReach} onClick={onReturn}>
          <PinIcon size={23} />
        </button>
      )
    case MapOriginKind.Nowhere:
    case MapOriginKind.Looking:
      return null
    default:
      return never(origin)
  }
}

export function MapBody({ chrome, origin, hiddenModes, boardStopIds, hasRoom, openView, onCannotDraw }: MapBodyProps) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MapView | undefined>(undefined)
  const [load, tell] = useReducer(mapLoadStateAfter, initialMapLoadState)
  const [stopsKind, setStopsKind] = useState(MapStopsKind.Idle)
  const [atStreetLevel, setAtStreetLevel] = useState(true)
  const [follow, setFollow] = useState<FollowState | undefined>(undefined)
  const [candidate, setCandidate] = useState<GeoPoint | undefined>(undefined)
  const [lastOffered, setLastOffered] = useState<GeoPoint | undefined>(undefined)
  const aimRef = useRef<HTMLSpanElement>(null)
  const offeredAtRef = useRef(0)
  const kind = mapLoadKindOf(load)
  const inputs: MapViewInputs = { origin, hiddenModes, boardStopIds, emPixels: rootEmPixels() }
  const latestRef = useRef({ chrome, inputs, hasRoom, onCannotDraw })
  const toldKeyRef = useRef('')
  const hadRoomRef = useRef(hasRoom)

  useEffect(() => {
    latestRef.current = { chrome, inputs, hasRoom, onCannotDraw }
  })

  useEffect(() => {
    if (canvasRef.current === null) {
      return
    }

    const { chrome: opened, inputs: first } = latestRef.current
    toldKeyRef.current = JSON.stringify(first)
    const opening = openView({
      container: canvasRef.current,
      inputs: first,
      keptView: opened.kept.view(),
      api: opened.api,
      onLoad: (event) => {
        tell(event)

        if (event === MapLoadEvent.Drawn) {
          latestRef.current.chrome.onDrawn()
        }
      },
      onCannotDraw: () => {
        latestRef.current.onCannotDraw()
      },
      onStops: setStopsKind,
      onStreetLevel: setAtStreetLevel,
      onOpenStop: (stop) => {
        latestRef.current.chrome.onOpenStop(stop)
      },
      onView: (shown) => {
        latestRef.current.chrome.kept.keep(shown)
      },
      onFollow: setFollow,
      onCandidate: setCandidate,
      hasRoom: () => latestRef.current.hasRoom,
      aim: () => spotOf(aimRef.current, canvasRef.current),
    })
    viewRef.current = opening

    return () => {
      viewRef.current = undefined
      opening.remove()
    }
  }, [openView])

  const inputsKey = JSON.stringify(inputs)

  useEffect(() => {
    if (hasRoom && toldKeyRef.current !== inputsKey) {
      toldKeyRef.current = inputsKey
      viewRef.current?.update(latestRef.current.inputs)
    }
  }, [inputsKey, hasRoom])

  useEffect(() => {
    if (hasRoom && !hadRoomRef.current) {
      viewRef.current?.retry()
    }

    hadRoomRef.current = hasRoom
  }, [hasRoom])

  const chip = kind === MapLoadKind.Loading ? undefined : stopsChipOf(stopsKind, atStreetLevel)
  const drawn = kind !== MapLoadKind.Loading
  const isLastKnown = drawn && origin.kind === MapOriginKind.Rider && origin.lastKnown === true
  const offered = drawn && chrome.onChoosePoint !== undefined ? candidate : undefined
  const isOffered = offered !== undefined

  if (offered !== undefined && offered !== lastOffered) {
    setLastOffered(offered)
  }

  const aimPhase = aimPhaseOf(offered, lastOffered)
  const aimed = offered ?? lastOffered

  useLayoutEffect(() => {
    if (isOffered) {
      offeredAtRef.current = performance.now()
    }
  }, [isOffered])

  useLayoutEffect(() => {
    const mark = aimRef.current

    if (aimPhase !== AimPhase.Leaving || mark === null) {
      return undefined
    }

    const forgetTheAim = () => {
      setLastOffered(undefined)
    }

    if (movesWithoutMotion()) {
      forgetTheAim()
      return undefined
    }

    mark.addEventListener('animationend', forgetTheAim)

    return () => {
      mark.removeEventListener('animationend', forgetTheAim)
    }
  }, [aimPhase])

  return (
    <>
      <div className="map-canvas" ref={canvasRef} {...componentMarkOf(ComponentMark.MapCanvas)} />
      {kind === MapLoadKind.Loading ? <MapLoadingLook /> : null}
      <div className={isOffered ? 'map-chips map-chips-aside' : 'map-chips'}>
        {kind === MapLoadKind.Incomplete ? (
          <button
            type="button"
            className="map-chip map-chip-retry"
            {...outOfReach}
            onClick={() => {
              viewRef.current?.retry()
            }}
          >
            {t('map.incomplete')}
          </button>
        ) : null}
        {isLastKnown ? (
          <span className="map-chip map-chip-last-known">
            <LastKnownRing className="map-chip-ring" />
            <span>{t('map.lastKnown')}</span>
          </span>
        ) : null}
        {chip === undefined ? null : <span className="map-chip">{chip}</span>}
      </div>
      <div className="map-floor">
        <div className="map-aim">
          <span className={aimClassOf(aimPhase)} ref={aimRef}>
            {aimed === undefined ? null : <MarkerShape marker={{ kind: MapMarkerKind.Candidate, point: aimed }} />}
          </span>
        </div>
        <div className="map-actions">
          {chrome.onChoosePoint === undefined ? null : (
            <button
              type="button"
              className={pillClassOf(aimPhase)}
              {...outOfReach}
              onClick={() => {
                if (offered === undefined || performance.now() - offeredAtRef.current < pillQuietMilliseconds) {
                  return
                }

                holdTapsFor(mapQuietAfterPillMilliseconds, canvasRef.current)
                latestRef.current.chrome.onChoosePoint?.(offered)
              }}
            >
              <PinIcon size={20} />
              <span className="map-pill-text">{t('map.here')}</span>
            </button>
          )}
          {drawn ? (
            <ReturnControl
              origin={origin}
              follow={follow}
              onReturn={() => {
                viewRef.current?.backToStart()
              }}
            />
          ) : null}
        </div>
      </div>
    </>
  )
}
