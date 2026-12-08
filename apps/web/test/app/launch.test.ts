import {
  defaultClientStore,
  favouriteOf,
  type StartChoice,
  StartChoiceKind,
  type StartChoiceState,
  TransportMode,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import {
  boardWithoutPlace,
  boardWithPlace,
  launchScreenOf,
  looksForPosition,
  placeBoardOf,
} from '../../src/app/launch.ts'
import { lineScreenOf } from '../../src/app/screen-rules.ts'
import {
  LineOrigin,
  ReturnTargetKind,
  type Screen,
  ScreenKind,
  StartScreenWay,
} from '../../src/app/use-screen-history.ts'
import type { LineOpening } from '../../src/line/line-opening.ts'
import { maison } from '../support/places.ts'

const plainpalais = favouriteOf({ id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] })

function stateWith(state: Partial<StartChoiceState>): StartChoiceState {
  return { ...defaultClientStore(), ...state }
}

describe('launchScreenOf (FR-008a, data-model.md ClientStore.startChoice)', () => {
  it('launches on the nearby board when no start-choice board answered yet, Start returning to the nearby choice', () => {
    expect(launchScreenOf(stateWith({ favourites: [plainpalais] }))).toEqual({
      screen: { kind: ScreenKind.Board },
      startReturnTo: { kind: ReturnTargetKind.NearbyChoice },
    })
  })

  it("launches on the reopen favourite's board with its copy, the back control leading to Start", () => {
    const state = stateWith({
      favourites: [plainpalais],
      startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id },
    })

    expect(launchScreenOf(state)).toEqual({
      screen: {
        kind: ScreenKind.Stop,
        stopId: plainpalais.id,
        stopName: plainpalais.name,
        stopModes: plainpalais.modes,
        startWay: StartScreenWay.Back,
      },
      startReturnTo: { kind: ReturnTargetKind.Favourite, stopId: plainpalais.id },
    })
  })

  it('launches on the nearby board when the reopen stop is no longer a favourite, or is gone from the stop list (AS-2.7)', () => {
    const choice: StartChoice = { kind: StartChoiceKind.Favourite, stopId: plainpalais.id }

    expect(launchScreenOf(stateWith({ startChoice: choice })).screen).toEqual({ kind: ScreenKind.Board })
    expect(
      launchScreenOf(stateWith({ favourites: [{ ...plainpalais, removedFromStopList: true }], startChoice: choice }))
        .screen,
    ).toEqual({ kind: ScreenKind.Board })
  })
})

describe('launchScreenOf with saved places in the list (003 T018: no place screen before G11)', () => {
  it("launches on the reopen favourite stop's board when places are listed around it", () => {
    const belAir = favouriteOf({ id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', modes: [TransportMode.Bus] })
    const state = stateWith({
      favourites: [maison, belAir, plainpalais, maison],
      startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id },
    })

    expect(launchScreenOf(state).screen).toEqual({
      kind: ScreenKind.Stop,
      stopId: plainpalais.id,
      stopName: plainpalais.name,
      stopModes: plainpalais.modes,
      startWay: StartScreenWay.Back,
    })
  })

  it('launches on the nearby board for a list that holds only places', () => {
    const state = stateWith({
      favourites: [maison],
      startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id },
    })

    expect(launchScreenOf(state).screen).toEqual({ kind: ScreenKind.Board })
  })
})

describe('launching on a saved place (003 G11, FR-013a, AS-3.8, research R11)', () => {
  const placeChoice: StartChoice = { kind: StartChoiceKind.Place, placeId: maison.id }

  it("launches on the reopen place's board, with the direct way to Start, which returns to that place", () => {
    const launch = launchScreenOf(stateWith({ favourites: [plainpalais, maison], startChoice: placeChoice }))

    expect(launch).toEqual({
      screen: { kind: ScreenKind.Board, placeId: maison.id, startWay: StartScreenWay.Back },
      startReturnTo: { kind: ReturnTargetKind.Place, placeId: maison.id },
    })
  })

  it('launches on the nearby board when the place was removed from the list (002 AS-2.7)', () => {
    expect(launchScreenOf(stateWith({ favourites: [plainpalais], startChoice: placeChoice }))).toEqual({
      screen: { kind: ScreenKind.Board },
      startReturnTo: { kind: ReturnTargetKind.NearbyChoice },
    })
  })

  it('builds the board entry of a place with its way to Start, and takes the place away keeping the rest', () => {
    const opened = placeBoardOf(maison.id, StartScreenWay.OwnControl)
    const returnTo = { kind: ReturnTargetKind.HeaderSearch } as const

    expect(opened).toEqual({ kind: ScreenKind.Board, placeId: maison.id, startWay: StartScreenWay.OwnControl })
    expect(boardWithoutPlace({ ...opened, returnTo })).toEqual({
      kind: ScreenKind.Board,
      startWay: StartScreenWay.OwnControl,
      returnTo,
    })
    expect(boardWithoutPlace({ kind: ScreenKind.Board })).toEqual({ kind: ScreenKind.Board })
    expect(boardWithPlace({ kind: ScreenKind.Board, returnTo }, maison.id)).toEqual({
      kind: ScreenKind.Board,
      placeId: maison.id,
      returnTo,
    })
    expect(boardWithPlace(opened, '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22').placeId).toBe(
      '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22',
    )
  })
})

const lineOpening: LineOpening = {
  pairs: [],
  stopIds: [],
  title: 'P+R Bernex',
  titleDestinationId: 'ch:1:sloid:93085',
  mode: TransportMode.Tram,
  lineCode: '14',
  lineColour: undefined,
  rowStopId: plainpalais.id,
}

const usingThePosition: Screen[] = [
  { kind: ScreenKind.Board },
  { kind: ScreenKind.Search, query: '' },
  lineScreenOf({ kind: LineOrigin.Nearby }, lineOpening),
]

const withoutThePosition: Screen[] = [
  {
    kind: ScreenKind.Stop,
    stopId: plainpalais.id,
    stopName: plainpalais.name,
    stopModes: [TransportMode.Tram],
    startWay: StartScreenWay.None,
  },
  lineScreenOf({ kind: LineOrigin.Stop, stopId: plainpalais.id }, lineOpening),
  { kind: ScreenKind.Settings },
  { kind: ScreenKind.Start },
  { kind: ScreenKind.Favourites },
  { kind: ScreenKind.Help },
  { kind: ScreenKind.About },
  { kind: ScreenKind.ReplaceActivation },
]

describe('looksForPosition (002 FR-011b, 006 FR-031, data-model Position source, "Watch rule")', () => {
  it.each(usingThePosition)('looks for the position on $kind', (screen) => {
    expect(looksForPosition(screen)).toBe(true)
  })

  it.each(withoutThePosition)('does not look for it on $kind', (screen) => {
    expect(looksForPosition(screen)).toBe(false)
  })
})
