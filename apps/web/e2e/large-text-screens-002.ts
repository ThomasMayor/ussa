import { never, TransportMode } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  accessToken,
  expect,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  StopBoardFixture,
} from './api-fixtures.ts'
import { openStopBoardThroughTheSearch, rows } from './announcements.ts'
import { favouriteToggle, openSearchResultsWithOneStarPressed, openSearchWithARefusedStar } from './favourites.ts'
import { hideModes, menuEntry, menuPanel, openSettings, openTheMenu, stopHeader } from './header.ts'
import {
  openBelAirWithTram14Hidden,
  openByStopWithTheStationLinesHidden,
  openEveryLineHidden,
  openSettingsWithHiddenLines,
  openTheLineStrip,
} from './hide-lines.ts'
import { helpChapterTitles, Licence, openAboutWithLicence, openHelpWithChapter } from './help-about.ts'
import type { LargeTextEntry } from './large-text-screens.ts'
import { openStartScreenState, StartScreenState, startScreenStateName } from './start-screens.ts'
import { refuseEveryStorageWrite, seedStoredText } from './store.ts'

enum LargeTextScreen002 {
  SettingsTrainsHidden = 'SettingsTrainsHidden',
  SettingsModesNotKept = 'SettingsModesNotKept',
  MenuOverTheBoard = 'MenuOverTheBoard',
  MenuOnSettings = 'MenuOnSettings',
  StopBoardStarPressed = 'StopBoardStarPressed',
  SearchResultsOneStarPressed = 'SearchResultsOneStarPressed',
  SearchStarRefused = 'SearchStarRefused',
  SettingsHiddenLines = 'SettingsHiddenLines',
  LineStrip = 'LineStrip',
  HiddenLineNotice = 'HiddenLineNotice',
  EveryLineHidden = 'EveryLineHidden',
  ByStopHiddenGroup = 'ByStopHiddenGroup',
  AboutOflText = 'AboutOflText',
  AboutMitText = 'AboutMitText',
}

const screens002: readonly LargeTextScreen002[] = [
  LargeTextScreen002.SettingsTrainsHidden,
  LargeTextScreen002.SettingsModesNotKept,
  LargeTextScreen002.MenuOverTheBoard,
  LargeTextScreen002.MenuOnSettings,
  LargeTextScreen002.StopBoardStarPressed,
  LargeTextScreen002.SearchResultsOneStarPressed,
  LargeTextScreen002.SearchStarRefused,
  LargeTextScreen002.SettingsHiddenLines,
  LargeTextScreen002.LineStrip,
  LargeTextScreen002.HiddenLineNotice,
  LargeTextScreen002.EveryLineHidden,
  LargeTextScreen002.ByStopHiddenGroup,
  LargeTextScreen002.AboutOflText,
  LargeTextScreen002.AboutMitText,
]

function screenName002(screen: LargeTextScreen002): string {
  switch (screen) {
    case LargeTextScreen002.SettingsTrainsHidden:
      return 'Paramètres with trains hidden'
    case LargeTextScreen002.SettingsModesNotKept:
      return 'Paramètres with the "not kept" strip under the modes'
    case LargeTextScreen002.MenuOverTheBoard:
      return 'the menu open over the nearby board'
    case LargeTextScreen002.MenuOnSettings:
      return 'the menu open on Paramètres, its entry current'
    case LargeTextScreen002.StopBoardStarPressed:
      return 'a stop board with its star pressed'
    case LargeTextScreen002.SearchResultsOneStarPressed:
      return 'the search results with one star pressed and two not'
    case LargeTextScreen002.SearchStarRefused:
      return 'the search with a refused star, its strip and its « ! »'
    case LargeTextScreen002.SettingsHiddenLines:
      return 'Paramètres with two hidden lines'
    case LargeTextScreen002.LineStrip:
      return 'the line strip unfolded under its row'
    case LargeTextScreen002.HiddenLineNotice:
      return 'the board notice naming a hidden line'
    case LargeTextScreen002.EveryLineHidden:
      return 'the card when every line is hidden'
    case LargeTextScreen002.ByStopHiddenGroup:
      return 'a "by stop" group of hidden lines'
    case LargeTextScreen002.AboutOflText:
      return 'À propos with the OFL text open'
    case LargeTextScreen002.AboutMitText:
      return 'À propos with the MIT text open'
    default:
      return never(screen)
  }
}

async function openBoard(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

async function openSettingsWithTrainsHidden(page: Page): Promise<void> {
  await openBoard(page)
  await openSettings(page)
  await hideModes(page, [TransportMode.Train])
}

async function openSettingsWithTheModesNotKept(page: Page): Promise<void> {
  await seedStoredText(page, JSON.stringify({ schemaVersion: 1, accessToken }))
  await refuseEveryStorageWrite(page)
  await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
  await page.goto('/')
  await expect(rows(page).first()).toBeVisible()
  await openSettings(page)
  await hideModes(page, [TransportMode.Train])
  await expect(page.locator('.message-strip')).toHaveText(t('modes.notKept'))
}

async function openStopBoardWithItsStarPressed(page: Page): Promise<void> {
  await page.context().clearPermissions()
  await openStopBoardThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp')
  const star = favouriteToggle(stopHeader(page), 'Plainpalais')
  await star.tap()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
}

async function openScreen002(page: Page, screen: LargeTextScreen002): Promise<void> {
  switch (screen) {
    case LargeTextScreen002.SettingsTrainsHidden:
      await openSettingsWithTrainsHidden(page)
      return
    case LargeTextScreen002.SettingsModesNotKept:
      await openSettingsWithTheModesNotKept(page)
      return
    case LargeTextScreen002.MenuOverTheBoard:
      await openBoard(page)
      await openTheMenu(page)
      return
    case LargeTextScreen002.MenuOnSettings:
      await openSettingsWithTrainsHidden(page)
      await openTheMenu(page)
      await expect(menuEntry(page, t('settings.title'))).toHaveAttribute('aria-current', 'page')
      await expect(menuPanel(page)).toBeVisible()
      return
    case LargeTextScreen002.StopBoardStarPressed:
      await openStopBoardWithItsStarPressed(page)
      return
    case LargeTextScreen002.SearchResultsOneStarPressed:
      await openSearchResultsWithOneStarPressed(page)
      return
    case LargeTextScreen002.SearchStarRefused:
      await openSearchWithARefusedStar(page)
      return
    case LargeTextScreen002.SettingsHiddenLines:
      await openSettingsWithHiddenLines(page)
      return
    case LargeTextScreen002.LineStrip:
      await openTheLineStrip(page)
      return
    case LargeTextScreen002.HiddenLineNotice:
      await openBelAirWithTram14Hidden(page)
      return
    case LargeTextScreen002.EveryLineHidden:
      await openEveryLineHidden(page)
      return
    case LargeTextScreen002.ByStopHiddenGroup:
      await openByStopWithTheStationLinesHidden(page)
      return
    case LargeTextScreen002.AboutOflText:
      await openAboutWithLicence(page, Licence.Ofl)
      return
    case LargeTextScreen002.AboutMitText:
      await openAboutWithLicence(page, Licence.Mit)
      return
    default:
      return never(screen)
  }
}

const startScreenStates: readonly StartScreenState[] = [
  StartScreenState.StartWithFavourites,
  StartScreenState.StartEmpty,
  StartScreenState.StartRemovedMark,
  StartScreenState.StartUndoOffered,
  StartScreenState.StartThirtyFavourites,
  StartScreenState.FavouritesWithFavourites,
  StartScreenState.FavouritesEmpty,
  StartScreenState.StopBoardFromStart,
  StartScreenState.StopBoardFromFavourites,
]

export const largeTextScreens002: readonly LargeTextEntry[] = [
  ...screens002.map((screen) => ({
    name: screenName002(screen),
    open: (page: Page) => openScreen002(page, screen),
  })),
  ...startScreenStates.map((state) => ({
    name: startScreenStateName(state),
    open: (page: Page) => openStartScreenState(page, state),
  })),
  ...helpChapterTitles.map((title) => ({
    name: `Aide with « ${title} » open`,
    open: (page: Page) => openHelpWithChapter(page, title),
  })),
]
