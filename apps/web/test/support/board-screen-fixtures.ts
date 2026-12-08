import {
  BoardScreenState,
  BoardView,
  type Departure,
  type HiddenLine,
  type KnownTransportMode,
  knownTransportModes,
  type NearbyBoard,
  Reach,
  SearchRadius,
  TransportMode,
} from '@nearby-departures/core'
import { screen, within } from '@testing-library/preact'
import { type Mock, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import type { BoardTiming } from '../../src/app/timing.ts'
import { type ReturnTarget, StartScreenWay } from '../../src/app/use-screen-history.ts'
import { type BoardChrome, BoardKind } from '../../src/board/board-screen.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import type { ShownModesChange } from '../../src/modes/shown-modes-change.ts'
import type { ObservedFix, PositionFix } from '../../src/position/position-source.ts'

export const now = Date.parse('2026-11-19T07:31:56+01:00')
export const minute = 60_000

export const belAir = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.2047,
  longitude: 6.143,
  modes: [TransportMode.Bus, TransportMode.Tram],
  distanceMeters: 12,
  walkingDistanceMeters: 20,
}
export const station = {
  id: 'ch:1:sloid:1008',
  name: 'Genève',
  latitude: 46.2102,
  longitude: 6.1424,
  modes: [TransportMode.Train],
  distanceMeters: 560,
  walkingDistanceMeters: 730,
}

export function departure(overrides: Partial<Departure>): Departure {
  return {
    destinationId: `test:${overrides.destination ?? 'P+R Bernex'}`,
    stopId: belAir.id,
    lineId: 'ojp:91014:_x0020_',
    directionId: 'H',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'P+R Bernex',
    timetabledAt: new Date(now + 4 * minute).toISOString(),
    cancelled: false,
    extraTrip: false,
    tripId: '2026-11-19|14',
    situationIds: [],
    ...overrides,
  }
}

export const board: NearbyBoard = {
  generatedAt: new Date(now).toISOString(),
  stops: [belAir, station],
  departures: [
    departure({
      lineId: 'ojp:910L2:B',
      lineCode: 'L2',
      mode: TransportMode.Train,
      stopId: station.id,
      platform: '3',
      destination: 'Annecy',
      timetabledAt: new Date(now + 12 * minute).toISOString(),
      tripId: 'l2',
    }),
    departure({
      platform: 'C',
      estimatedAt: new Date(now + 5 * minute).toISOString(),
      tripId: 'tram-14',
    }),
    departure({
      lineId: 'ojp:92002:Q',
      lineCode: '2',
      mode: TransportMode.Bus,
      destination: 'Jonction',
      platform: 'D',
      timetabledAt: new Date(now + 7 * minute).toISOString(),
      estimatedAt: new Date(now + 7 * minute).toISOString(),
      cancelled: true,
      tripId: 'bus-2',
    }),
  ],
  hiddenModes: [],
}

export interface ViewChanges extends Partial<Omit<BoardScreenView, 'fix'>> {
  fix?: PositionFix | undefined
}

export const shownFix: ObservedFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12, observedAt: now }

export function viewOf(changes: ViewChanges): BoardScreenView {
  const { fix, ...overrides } = { fix: shownFix, ...changes }

  return {
    screenState: BoardScreenState.Live,
    board,
    answeredBoard: overrides.board ?? board,
    now,
    reach: Reach.FromRider,
    fix: fix === undefined ? undefined : { observedAt: now, ...fix },
    failureContext: undefined,
    answerNumber: 0,
    latestAnswerNumber: () => overrides.answerNumber ?? 0,
    refresh: vi.fn<() => void>(),
    ...overrides,
  }
}

export function rows(): HTMLElement[] {
  return within(screen.getByRole('list', { name: t('board.departures') })).getAllByRole('listitem')
}

export function nearbyChrome(): BoardChrome & { kind: BoardKind.Nearby } {
  return {
    kind: BoardKind.Nearby,
    onStartScreen: vi.fn<() => void>(),
    onSearch: vi.fn<() => void>(),
    onRetryPosition: vi.fn<() => void>(),
    boardView: BoardView.ByLine,
    onBoardViewChange: vi.fn<(view: BoardView) => void>(),
    viewNotKept: false,
    modesNotKept: false,
    radius: SearchRadius.Nearby,
    onWidenRadius: vi.fn<() => void>(),
    onBoardShown: vi.fn<(timing: BoardTiming) => void>(),
    shownModes: knownTransportModes,
    onShownModesChange: vi.fn<(change: ShownModesChange) => void>(),
    hiddenLinesHere: [],
    stopsOnlyHidden: [],
    onHideLine: vi.fn<(line: HiddenLine) => Promise<boolean>>(() => Promise.resolve(true)),
    onShowLines: vi.fn<(lines: readonly HiddenLine[]) => Promise<boolean>>(() => Promise.resolve(true)),
  }
}

export function stopChrome(
  stopName = 'Genève, Bel-Air',
  stopId = `test-stop:${stopName}`,
): BoardChrome & { kind: BoardKind.Stop } {
  return {
    kind: BoardKind.Stop,
    stopId,
    stopName,
    favourite: { id: stopId, name: stopName, modes: [TransportMode.Tram] },
    startWay: StartScreenWay.None,
    onMarked: undefined,
    onBack: vi.fn<() => void>(),
    onBackToStart: vi.fn<() => void>(),
    onStartScreen: vi.fn<() => void>(),
    onSearch: vi.fn<(returnTo: ReturnTarget) => void>(),
    onBoardShown: undefined,
  }
}

export interface ModeChoosingChrome {
  shownModes: readonly KnownTransportMode[]
  onShownModesChange: Mock<(change: ShownModesChange) => void>
}

export function shownModesAfterLastChange(chrome: ModeChoosingChrome): KnownTransportMode[] | undefined {
  const change = chrome.onShownModesChange.mock.lastCall?.[0]

  return change?.(chrome.shownModes)
}
