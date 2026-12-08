import { never } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect } from './api-fixtures.ts'
import { Licence, openAboutWithLicence } from './help-about.ts'
import type { LargeTextEntry } from './large-text-screens.ts'
import {
  lineHeading,
  openTheCornavinBelAirBoard,
  openTheMeyrinLine,
  tapOutsideTheRowControls,
  ziplo,
} from './line-screen.ts'
import { rows } from './announcements.ts'
import { mapEntryPattern, openTheBoardWithTheMap } from './map.ts'
import { aimAway, chooseAPlace, openTheLocationDeniedCard } from './place.ts'
import {
  accuracyTitle,
  bureau,
  longPlaceName,
  maison,
  openWithPlaces,
  placeOpen,
  renameControl,
  renameField,
  savePositionShortcut,
  thirtyEntriesOfBothKinds,
} from './saved-places.ts'
import { favouriteOpens, openFavouritesFromTheMenu, startEditing, thirtyFavourites } from './start.ts'
import { stopEntriesOf } from './store.ts'

export enum LargeTextScreen003 {
  LineOfAMergedRow = 'LineOfAMergedRow',
  LineAtOneStop = 'LineAtOneStop',
  BoardWithTheMap = 'BoardWithTheMap',
  MapThatCannotLoad = 'MapThatCannotLoad',
  MapOfferingAPoint = 'MapOfferingAPoint',
  BoardAroundAPlace = 'BoardAroundAPlace',
  DeniedCardWithTheMapAction = 'DeniedCardWithTheMapAction',
  FavouritesOfBothKinds = 'FavouritesOfBothKinds',
  RenameFormOfAPlace = 'RenameFormOfAPlace',
  BoardAroundASavedPlace = 'BoardAroundASavedPlace',
  PoorPositionConfirmation = 'PoorPositionConfirmation',
  AboutMapLibreText = 'AboutMapLibreText',
}

export const screens003: readonly LargeTextScreen003[] = [
  LargeTextScreen003.LineOfAMergedRow,
  LargeTextScreen003.LineAtOneStop,
  LargeTextScreen003.BoardWithTheMap,
  LargeTextScreen003.MapThatCannotLoad,
  LargeTextScreen003.MapOfferingAPoint,
  LargeTextScreen003.BoardAroundAPlace,
  LargeTextScreen003.DeniedCardWithTheMapAction,
  LargeTextScreen003.FavouritesOfBothKinds,
  LargeTextScreen003.RenameFormOfAPlace,
  LargeTextScreen003.BoardAroundASavedPlace,
  LargeTextScreen003.PoorPositionConfirmation,
  LargeTextScreen003.AboutMapLibreText,
]

export function screenName003(screen: LargeTextScreen003): string {
  switch (screen) {
    case LargeTextScreen003.LineOfAMergedRow:
      return 'the line screen of a row served by two stops'
    case LargeTextScreen003.LineAtOneStop:
      return 'the line screen of a "par arrêt" row, at one stop'
    case LargeTextScreen003.BoardWithTheMap:
      return 'the nearby board with the map shown'
    case LargeTextScreen003.MapThatCannotLoad:
      return 'the nearby board with the strip of a map that cannot load'
    case LargeTextScreen003.MapOfferingAPoint:
      return 'the map offering the departures around its aim'
    case LargeTextScreen003.BoardAroundAPlace:
      return 'the nearby board around a chosen place'
    case LargeTextScreen003.DeniedCardWithTheMapAction:
      return 'the location-denied card offering to choose a place on the map'
    case LargeTextScreen003.FavouritesOfBothKinds:
      return 'Favoris with 30 entries mixing stops and places, in edit mode'
    case LargeTextScreen003.RenameFormOfAPlace:
      return 'the rename form of a place row'
    case LargeTextScreen003.BoardAroundASavedPlace:
      return 'the nearby board around a saved place with a 40-character name'
    case LargeTextScreen003.PoorPositionConfirmation:
      return 'the confirmation of a poor position in place of the shortcut'
    case LargeTextScreen003.AboutMapLibreText:
      return "À propos with the text of MapLibre's licence open"
    default:
      return never(screen)
  }
}

export async function openScreen003(page: Page, screen: LargeTextScreen003): Promise<void> {
  switch (screen) {
    case LargeTextScreen003.LineOfAMergedRow:
      await openTheMeyrinLine(page)
      return
    case LargeTextScreen003.LineAtOneStop:
      await openTheCornavinBelAirBoard(page)
      await page.getByRole('button', { name: t('board.view.byStop'), exact: true }).tap()
      await tapOutsideTheRowControls(page.locator('.stop-group').nth(1).locator('.way-out').first())
      await expect(lineHeading(page, ziplo.destination)).toBeVisible()
      return
    case LargeTextScreen003.BoardWithTheMap:
      await openTheBoardWithTheMap(page, { shown: true })
      return
    case LargeTextScreen003.MapThatCannotLoad:
      await page.route(mapEntryPattern, (route) => route.abort('failed'))
      await openTheBoardWithTheMap(page, { shown: true, awaitsTheDrawing: false })
      await expect(page.locator('.map-strip')).toContainText(t('map.unavailable'))
      return
    case LargeTextScreen003.MapOfferingAPoint:
      await openTheBoardWithTheMap(page, { shown: true })
      await aimAway(page)
      return
    case LargeTextScreen003.BoardAroundAPlace:
      await openTheBoardWithTheMap(page, { shown: true })
      await chooseAPlace(page)
      await expect(rows(page).first()).toBeVisible()
      return
    case LargeTextScreen003.DeniedCardWithTheMapAction:
      await openTheLocationDeniedCard(page)
      await expect(page.locator('.state-action', { hasText: t('state.action.chooseOnMap') })).toBeVisible()
      return
    case LargeTextScreen003.FavouritesOfBothKinds:
      await openWithPlaces(page, thirtyEntriesOfBothKinds(stopEntriesOf(thirtyFavourites)))
      await openFavouritesFromTheMenu(page)
      await startEditing(page)
      await expect(favouriteOpens(page)).toHaveCount(30)
      return
    case LargeTextScreen003.RenameFormOfAPlace:
      await openWithPlaces(page, [maison, bureau])
      await openFavouritesFromTheMenu(page)
      await startEditing(page)
      await renameControl(page, maison.name).tap()
      await expect(renameField(page)).toBeFocused()
      return
    case LargeTextScreen003.BoardAroundASavedPlace:
      await openWithPlaces(page, [{ ...maison, name: longPlaceName }])
      await openFavouritesFromTheMenu(page)
      await placeOpen(page, maison).tap()
      await expect(rows(page).first()).toBeVisible()
      return
    case LargeTextScreen003.PoorPositionConfirmation:
      await page.context().setGeolocation({ latitude: 46.2047, longitude: 6.143, accuracy: 180 })
      await openWithPlaces(page, [])
      await expect(rows(page).first()).toBeVisible()
      await savePositionShortcut(page).tap()
      await expect(accuracyTitle(page, 180)).toBeFocused()
      return
    case LargeTextScreen003.AboutMapLibreText:
      await openAboutWithLicence(page, Licence.MapLibre)
      return
    default:
      return never(screen)
  }
}

export const largeTextScreens003: readonly LargeTextEntry[] = screens003.map((screen) => ({
  name: screenName003(screen),
  open: (page: Page) => openScreen003(page, screen),
}))
