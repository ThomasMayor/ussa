import { type FavouriteStop, never } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { stopDisplayName } from '../src/board/stop-name.ts'
import { expect } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { favouriteToggle, plainpalaisFavourite } from './favourites.ts'
import { stopHeader } from './header.ts'
import {
  emptyFavouritesTitle,
  favouriteNames,
  favouriteOpen,
  goHomeThroughTheHouse,
  homeControl,
  homeLead,
  morningFavourites,
  openFavouritesFromTheMenu,
  openWithFavourites,
  removeControl,
  removedMark,
  startEditing,
  thirtyFavourites,
  undoRow,
  vernierFavourite,
} from './start.ts'

export enum StartScreenState {
  StartWithFavourites = 'StartWithFavourites',
  StartEmpty = 'StartEmpty',
  StartRemovedMark = 'StartRemovedMark',
  StartUndoOffered = 'StartUndoOffered',
  StartThirtyFavourites = 'StartThirtyFavourites',
  FavouritesWithFavourites = 'FavouritesWithFavourites',
  FavouritesEmpty = 'FavouritesEmpty',
  StopBoardFromStart = 'StopBoardFromStart',
  StopBoardFromFavourites = 'StopBoardFromFavourites',
}

export function startScreenStateName(state: StartScreenState): string {
  switch (state) {
    case StartScreenState.StartWithFavourites:
      return "Page d'accueil with two favourites"
    case StartScreenState.StartEmpty:
      return "Page d'accueil with no favourite"
    case StartScreenState.StartRemovedMark:
      return "Page d'accueil with a favourite marked as removed from the stop list"
    case StartScreenState.StartUndoOffered:
      return "Page d'accueil editing, with the undo offered after a remove"
    case StartScreenState.StartThirtyFavourites:
      return "Page d'accueil with 30 favourites"
    case StartScreenState.FavouritesWithFavourites:
      return 'Favoris with two favourites'
    case StartScreenState.FavouritesEmpty:
      return 'Favoris with no favourite'
    case StartScreenState.StopBoardFromStart:
      return "a favourite's stop board opened from Page d'accueil (the house as its back), its star pressed"
    case StartScreenState.StopBoardFromFavourites:
      return "a favourite's stop board opened from Favoris (the chevron and its own house), its star pressed"
    default:
      return never(state)
  }
}

async function openTheBoardWith(page: Page, favourites: readonly FavouriteStop[]): Promise<void> {
  await openWithFavourites(page, favourites)
  await expect(homeLead(page)).toBeVisible()
}

async function expectThePlainpalaisBoardWithItsStarPressed(page: Page): Promise<void> {
  await expect(rows(page).first()).toBeVisible()
  await expect(favouriteToggle(stopHeader(page), stopDisplayName(plainpalaisFavourite.name))).toHaveAttribute(
    'aria-pressed',
    'true',
  )
}

export async function openStartScreenState(page: Page, state: StartScreenState): Promise<void> {
  switch (state) {
    case StartScreenState.StartWithFavourites:
      await openTheBoardWith(page, morningFavourites)
      await goHomeThroughTheHouse(page)
      await expect(favouriteNames(page)).toHaveCount(2)
      return
    case StartScreenState.StartEmpty:
      await openTheBoardWith(page, [])
      await goHomeThroughTheHouse(page)
      await expect(emptyFavouritesTitle(page)).toBeVisible()
      return
    case StartScreenState.StartRemovedMark:
      await openTheBoardWith(page, [{ ...plainpalaisFavourite, removedFromStopList: true }, vernierFavourite])
      await goHomeThroughTheHouse(page)
      await expect(removedMark(page, plainpalaisFavourite)).toBeVisible()
      return
    case StartScreenState.StartUndoOffered:
      await openTheBoardWith(page, morningFavourites)
      await goHomeThroughTheHouse(page)
      await startEditing(page)
      await removeControl(page, stopDisplayName(vernierFavourite.name)).tap()
      await expect(undoRow(page)).toBeVisible()
      return
    case StartScreenState.StartThirtyFavourites:
      await openTheBoardWith(page, thirtyFavourites)
      await goHomeThroughTheHouse(page)
      await expect(favouriteNames(page)).toHaveCount(thirtyFavourites.length)
      return
    case StartScreenState.FavouritesWithFavourites:
      await openTheBoardWith(page, morningFavourites)
      await openFavouritesFromTheMenu(page)
      await expect(favouriteNames(page)).toHaveCount(2)
      return
    case StartScreenState.FavouritesEmpty:
      await openTheBoardWith(page, [])
      await openFavouritesFromTheMenu(page)
      await expect(emptyFavouritesTitle(page)).toBeVisible()
      return
    case StartScreenState.StopBoardFromStart:
      await openTheBoardWith(page, morningFavourites)
      await goHomeThroughTheHouse(page)
      await favouriteOpen(page, plainpalaisFavourite).tap()
      await expectThePlainpalaisBoardWithItsStarPressed(page)
      await expect(homeLead(page)).toBeVisible()
      return
    case StartScreenState.StopBoardFromFavourites:
      await openTheBoardWith(page, morningFavourites)
      await openFavouritesFromTheMenu(page)
      await favouriteOpen(page, plainpalaisFavourite).tap()
      await expectThePlainpalaisBoardWithItsStarPressed(page)
      await expect(homeControl(page)).toBeVisible()
      return
    default:
      return never(state)
  }
}
