import { never } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
} from './api-fixtures.ts'
import {
  cardAction,
  departures,
  holdGeolocation,
  openStopBoardThroughTheSearch,
  rows,
  searchField,
  searchResults,
  stateTitle,
} from './announcements.ts'
import { openSettings, settingsHeading, stopHeader } from './header.ts'
import {
  aboutHeading,
  helpHeading,
  openAboutFromTheMenu,
  openHelpFromTheMenu,
  openTheBelAirBoard,
} from './help-about.ts'
import {
  favouritesHeading,
  morningFavourites,
  openFavouritesFromTheMenu,
  openStartFromTheMenu,
  openWithFavourites,
  startHeading,
} from './start.ts'

export enum MenuScreen {
  NearbyLive = 'NearbyLive',
  Locating = 'Locating',
  LocationDenied = 'LocationDenied',
  OfflineCard = 'OfflineCard',
  Activation = 'Activation',
  StopBoard = 'StopBoard',
  Search = 'Search',
  Settings = 'Settings',
  Start = 'Start',
  Favourites = 'Favourites',
  Help = 'Help',
  About = 'About',
}

export const menuEntryNames = [
  t('start.title'),
  t('favourites.title'),
  t('settings.title'),
  t('help.title'),
  t('about.title'),
]

export function menuEntryNamesOn(screen: MenuScreen): string[] {
  switch (screen) {
    case MenuScreen.NearbyLive:
      return [...menuEntryNames.slice(0, 2), t('menu.savePosition'), ...menuEntryNames.slice(2)]
    case MenuScreen.Locating:
    case MenuScreen.LocationDenied:
    case MenuScreen.OfflineCard:
    case MenuScreen.Activation:
    case MenuScreen.StopBoard:
    case MenuScreen.Search:
    case MenuScreen.Settings:
    case MenuScreen.Start:
    case MenuScreen.Favourites:
    case MenuScreen.Help:
    case MenuScreen.About:
      return menuEntryNames
    default:
      return never(screen)
  }
}

export function menuScreenName(screen: MenuScreen): string {
  switch (screen) {
    case MenuScreen.NearbyLive:
      return 'the live nearby board'
    case MenuScreen.Locating:
      return 'the locating card'
    case MenuScreen.LocationDenied:
      return 'the location denied card'
    case MenuScreen.OfflineCard:
      return 'the offline card'
    case MenuScreen.Activation:
      return 'the activation screen'
    case MenuScreen.StopBoard:
      return 'a stop board'
    case MenuScreen.Search:
      return 'the search'
    case MenuScreen.Settings:
      return 'Paramètres'
    case MenuScreen.Start:
      return "Page d'accueil"
    case MenuScreen.Favourites:
      return 'Favoris'
    case MenuScreen.Help:
      return 'Aide'
    case MenuScreen.About:
      return 'À propos'
    default:
      return never(screen)
  }
}

export function currentMenuEntryOf(screen: MenuScreen): string | undefined {
  switch (screen) {
    case MenuScreen.Settings:
      return t('settings.title')
    case MenuScreen.Start:
      return t('start.title')
    case MenuScreen.Favourites:
      return t('favourites.title')
    case MenuScreen.Help:
      return t('help.title')
    case MenuScreen.About:
      return t('about.title')
    case MenuScreen.NearbyLive:
    case MenuScreen.Locating:
    case MenuScreen.LocationDenied:
    case MenuScreen.OfflineCard:
    case MenuScreen.Activation:
    case MenuScreen.StopBoard:
    case MenuScreen.Search:
      return undefined
    default:
      return never(screen)
  }
}

export async function openMenuScreen(page: Page, screen: MenuScreen): Promise<Locator> {
  switch (screen) {
    case MenuScreen.NearbyLive:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      await expect(rows(page).first()).toBeVisible()
      return departures(page)
    case MenuScreen.Locating:
      await holdGeolocation(page)
      await openActivated(page)
      return stateTitle(page, 1, t('state.locating.title'))
    case MenuScreen.LocationDenied:
      await page.context().clearPermissions()
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      return stateTitle(page, 1, t('state.locationDenied.title'))
    case MenuScreen.OfflineCard:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await failNearbyRequestsWithNetworkError(page)
      await openActivated(page)
      return stateTitle(page, 1, t('state.serverUnreachable.title'))
    case MenuScreen.Activation:
      await page.goto('/')
      return stateTitle(page, 1, t('state.notActivated.title'))
    case MenuScreen.StopBoard:
      await page.context().clearPermissions()
      await openStopBoardThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin')
      return stopHeader(page).getByRole('heading', { level: 1 })
    case MenuScreen.Search:
      await page.context().clearPermissions()
      await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: true })
      await openActivated(page)
      await cardAction(page, t('search.placeholder')).tap()
      await searchField(page).fill('cornavin')
      await expect(searchResults(page)).not.toHaveCount(0)
      return searchField(page)
    case MenuScreen.Settings:
      await openTheBelAirBoard(page)
      await openSettings(page)
      return settingsHeading(page)
    case MenuScreen.Start:
      await openWithFavourites(page, morningFavourites)
      await expect(rows(page).first()).toBeVisible()
      await openStartFromTheMenu(page)
      return startHeading(page)
    case MenuScreen.Favourites:
      await openWithFavourites(page, morningFavourites)
      await expect(rows(page).first()).toBeVisible()
      await openFavouritesFromTheMenu(page)
      return favouritesHeading(page)
    case MenuScreen.Help:
      await openTheBelAirBoard(page)
      await openHelpFromTheMenu(page)
      return helpHeading(page)
    case MenuScreen.About:
      await openTheBelAirBoard(page)
      await openAboutFromTheMenu(page)
      return aboutHeading(page)
    default:
      return never(screen)
  }
}
