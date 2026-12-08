import type { ShownModesChange } from '../modes/shown-modes-change.ts'
import {
  type BoardView,
  type ClientStore,
  type GeoPoint,
  type HiddenLine,
  hiddenModesOf,
  type KnownTransportMode,
  knownTransportModes,
  type SearchRadius,
  type StopCopy,
  never,
} from '@nearby-departures/core'
import type { BoardTiming } from '../app/timing.ts'
import type { ReturnTarget, StartScreenWay } from '../app/use-screen-history.ts'
import type { LineOpening } from '../line/line-opening.ts'
import type { MapChrome } from '../map/map-chrome.ts'
import type { PlaceDropNotice } from '../place/place-drop-notice.tsx'
import type { PlaceNotice } from '../place/save-place.ts'
import type { PositionFix } from '../position/position-source.ts'

export enum BoardKind {
  Nearby = 'Nearby',
  Stop = 'Stop',
}

export type BoardChrome = NearbyChrome | StopChrome

export interface StopChrome {
  kind: BoardKind.Stop
  stopId: string
  stopName: string
  favourite: StopCopy
  startWay: StartScreenWay
  onMarked: ((store: ClientStore) => ClientStore) | undefined
  onBack: () => void
  onBackToStart: () => void
  onStartScreen: () => void
  onSearch: (returnTo: ReturnTarget) => void
  onBoardShown: ((timing: BoardTiming) => void) | undefined
  onOpenLine?: ((opening: LineOpening) => void) | undefined
}

export interface PlaceChrome {
  key: string
  point: GeoPoint
  name: string
  onBackToPosition: () => void
  onSave?: (() => Promise<PlaceNotice | undefined>) | undefined
}

export interface PositionSaving {
  onSave: (fix: PositionFix) => Promise<PlaceNotice | undefined>
}

export interface NearbyChrome {
  kind: BoardKind.Nearby
  place?: PlaceChrome | undefined
  placeDropNotice?: PlaceDropNotice | undefined
  positionSaving?: PositionSaving | undefined
  onStartScreen: () => void
  onSearch: (returnTo: ReturnTarget) => void
  onRetryPosition: (() => void) | undefined
  radius: SearchRadius
  onWidenRadius: (() => void) | undefined
  onBoardShown: (timing: BoardTiming) => void
  boardView: BoardView
  onBoardViewChange: (view: BoardView) => void
  viewNotKept: boolean
  modesNotKept: boolean
  shownModes: readonly KnownTransportMode[]
  onShownModesChange: (change: ShownModesChange) => void
  hiddenLinesHere: readonly HiddenLine[]
  stopsOnlyHidden: readonly string[]
  onHideLine: (line: HiddenLine) => Promise<boolean>
  onShowLines: (lines: readonly HiddenLine[]) => Promise<boolean>
  onOpenLine?: ((opening: LineOpening) => void) | undefined
  map?: MapChrome | undefined
}

export function modesMissingFrom(
  chrome: BoardChrome,
  boardHiddenModes: readonly KnownTransportMode[],
): KnownTransportMode[] {
  const hidden = hiddenModesOfChrome(chrome)
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return knownTransportModes.filter((mode) => hidden.includes(mode) || boardHiddenModes.includes(mode))
    case BoardKind.Stop:
      return []
    default:
      return never(chrome)
  }
}

export function hiddenModesOfChrome(chrome: BoardChrome): KnownTransportMode[] {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return hiddenModesOf(chrome.shownModes)
    case BoardKind.Stop:
      return []
    default:
      return never(chrome)
  }
}
