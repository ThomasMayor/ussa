import { isInsideCoveredArea, type KnownTransportMode, never } from '@nearby-departures/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { reducedMotionQuery } from '../board/motion.ts'
import { t } from '../i18n/t.ts'
import { Layout, type ScreenSize } from '../layout/layout.ts'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'
import { outOfReach } from '../ui/out-of-reach.ts'
import { MapIcon, WarnIcon } from '../ui/icons.tsx'
import type { MapChrome, MapViewModule } from './map-chrome.ts'
import { type MapOrigin, MapOriginKind } from './map-origin.ts'
import type { MapRoom } from './map-room.ts'

export const mapPanelMotionMilliseconds = 180

export { outOfReach } from '../ui/out-of-reach.ts'

export function MapControl({ chrome }: { chrome: MapChrome }) {
  return (
    <button
      type="button"
      className="map-control"
      {...componentMarkOf(ComponentMark.MapControl)}
      {...outOfReach}
      onClick={() => {
        chrome.onShownChange(!chrome.shown)
      }}
    >
      <MapIcon size={26} />
    </button>
  )
}

export enum MapPanelPhase {
  Hidden = 'Hidden',
  Opening = 'Opening',
  Shown = 'Shown',
  Closing = 'Closing',
}

export function movesWithoutMotion(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia(reducedMotionQuery).matches
}

export function useMapPanelPhase(shown: boolean): MapPanelPhase {
  const [phase, setPhase] = useState(shown ? MapPanelPhase.Shown : MapPanelPhase.Hidden)
  const settledOnRef = useRef(shown)

  useEffect(() => {
    if (settledOnRef.current === shown) {
      return
    }

    settledOnRef.current = shown
    const settled = shown ? MapPanelPhase.Shown : MapPanelPhase.Hidden

    if (movesWithoutMotion()) {
      setPhase(settled)
      return
    }

    setPhase(shown ? MapPanelPhase.Opening : MapPanelPhase.Closing)
    const timer = setTimeout(() => {
      setPhase(settled)
    }, mapPanelMotionMilliseconds)

    return () => {
      clearTimeout(timer)
    }
  }, [shown])

  return phase
}

export function mapPanelMoves(phase: MapPanelPhase): boolean {
  switch (phase) {
    case MapPanelPhase.Opening:
    case MapPanelPhase.Closing:
      return true
    case MapPanelPhase.Shown:
    case MapPanelPhase.Hidden:
      return false
    default:
      return never(phase)
  }
}

function panelClassOf(phase: MapPanelPhase): string {
  switch (phase) {
    case MapPanelPhase.Opening:
      return 'map-panel map-panel-opening'
    case MapPanelPhase.Closing:
      return 'map-panel map-panel-closing'
    case MapPanelPhase.Shown:
    case MapPanelPhase.Hidden:
      return 'map-panel'
    default:
      return never(phase)
  }
}

export function MapLoadingLook() {
  return (
    <div className="map-loading">
      <span className="map-loading-sweep" />
      <span className="map-chip">{t('map.loading')}</span>
    </div>
  )
}

interface MapStripProps {
  text: string
  onRetry?: (() => void) | undefined
}

function MapStrip({ text, onRetry }: MapStripProps) {
  return (
    <div className="map-strip" aria-hidden="true" {...componentMarkOf(ComponentMark.MapPanel)}>
      <WarnIcon size={22} />
      <span className="map-strip-text">{text}</span>
      {onRetry === undefined ? null : (
        <button type="button" className="map-strip-retry" {...outOfReach} onClick={onRetry}>
          {t('state.action.retry')}
        </button>
      )}
    </div>
  )
}

enum MapFailure {
  Unavailable = 'Unavailable',
  Unsupported = 'Unsupported',
}

let drawsMapsHere: boolean | undefined

function drawsMaps(): boolean {
  if (drawsMapsHere === undefined) {
    const context = document.createElement('canvas').getContext('webgl2')
    drawsMapsHere = context !== null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  }

  return drawsMapsHere
}

type PanelSizeStyle = { height: string } | { width: string; height: string } | undefined

function pixels(length: number): string {
  return `${String(length)}px`
}

function panelSizeOf({ layout, height }: MapRoom, lastSize: ScreenSize | undefined): PanelSizeStyle {
  if (height === undefined) {
    return lastSize === undefined ? undefined : { width: pixels(lastSize.width), height: pixels(lastSize.height) }
  }

  return layout === Layout.SideBySide || height === 0 ? undefined : { height: pixels(height) }
}

export interface MapPanelProps {
  chrome: MapChrome
  phase: MapPanelPhase
  ready: boolean
  origin: MapOrigin
  hiddenModes: readonly KnownTransportMode[]
  boardStopIds: readonly string[]
  offline: boolean
  room: MapRoom
}

export function MapPanel({ chrome, phase, ready, origin, hiddenModes, boardStopIds, offline, room }: MapPanelProps) {
  const hasRoom = room.height !== undefined
  const roomRef = useRef<HTMLDivElement>(null)
  const [lastSize, setLastSize] = useState<ScreenSize | undefined>(undefined)
  const [module, setModule] = useState<MapViewModule | undefined>(undefined)
  const [loadFailure, setFailure] = useState<MapFailure | undefined>(undefined)
  const [draws, setDraws] = useState<boolean | undefined>(undefined)
  const [attempt, setAttempt] = useState(0)
  const outside = origin.kind === MapOriginKind.Rider && !isInsideCoveredArea(origin.fix)
  const wanted = ready && !outside && draws === true && (hasRoom || module !== undefined)
  const failure = draws === false ? MapFailure.Unsupported : loadFailure
  const chromeRef = useRef(chrome)

  useEffect(() => {
    chromeRef.current = chrome
  })

  useEffect(() => {
    const { canDraw = drawsMaps } = chromeRef.current
    setDraws(canDraw())
  }, [])

  useEffect(() => {
    if (!wanted) {
      return
    }

    const { loadView = () => import('./map-entry.ts') } = chromeRef.current
    let dropped = false
    loadView().then(
      (loaded) => {
        if (!dropped) {
          setModule(loaded)
        }
      },
      () => {
        if (!dropped) {
          setFailure(MapFailure.Unavailable)
        }
      },
    )

    return () => {
      dropped = true
    }
  }, [wanted, attempt])

  useLayoutEffect(() => {
    const shown = roomRef.current

    if (hasRoom && shown !== null) {
      const { clientWidth: width, clientHeight: height } = shown
      setLastSize((size) => (size?.width === width && size.height === height ? size : { width, height }))
    }
  }, [hasRoom, room, module])

  if (!hasRoom && (outside || failure !== undefined || module === undefined)) {
    return null
  }

  if (outside) {
    return <MapStrip text={t('map.outsideArea')} />
  }

  switch (failure) {
    case MapFailure.Unsupported:
      return <MapStrip text={t('map.unsupported')} />
    case MapFailure.Unavailable:
      return (
        <MapStrip
          text={offline ? t('map.unavailableOffline') : t('map.unavailable')}
          onRetry={() => {
            setFailure(undefined)
            setAttempt((count) => count + 1)
          }}
        />
      )
    case undefined:
      break
    default:
      return never(failure)
  }

  const size = panelSizeOf(room, lastSize)

  return (
    <div
      className={hasRoom ? panelClassOf(phase) : 'map-panel map-panel-without-room'}
      aria-hidden="true"
      style={size}
      {...componentMarkOf(ComponentMark.MapPanel)}
    >
      <div className="map-room" style={size} ref={roomRef}>
        {module === undefined ? (
          <MapLoadingLook />
        ) : (
          <module.MapBody
            chrome={chrome}
            origin={origin}
            hiddenModes={hiddenModes}
            boardStopIds={boardStopIds}
            hasRoom={hasRoom}
            openView={module.openMapView}
            onCannotDraw={() => {
              setFailure(MapFailure.Unsupported)
            }}
          />
        )}
        <span className="map-attribution">{t('map.attribution')}</span>
      </div>
    </div>
  )
}
