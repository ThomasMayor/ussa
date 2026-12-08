import { knownTransportModes, TransportMode } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import {
  accessToken,
  expect,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import { modeToggle, openStopBoardThroughTheSearch, rows, searchResultList } from './announcements.ts'
import { expectNoViolations } from './axe.ts'
import { favouriteToggle, openSearchResultsWithOneStarPressed, openSearchWithARefusedStar } from './favourites.ts'
import { hideModes, menuEntry, openSettings, openTheMenu, stopHeader } from './header.ts'
import {
  helpChapterTitles,
  licences,
  licenceTitle,
  openAboutFromTheMenu,
  openAboutWithLicence,
  openCredits,
  openHelpFromTheMenu,
  openHelpWithChapter,
  openTheBelAirBoard,
} from './help-about.ts'
import {
  openBelAirWithTram14Hidden,
  openByStopWithTheStationLinesHidden,
  openEveryLineHidden,
  openSettingsWithHiddenLines,
  openTheLineStrip,
} from './hide-lines.ts'
import { openStartScreenState, StartScreenState, startScreenStateName } from './start-screens.ts'
import { refuseEveryStorageWrite, seedStoredText } from './store.ts'

test.describe('002 accessibility of the menu and Paramètres (FR-033, constitution IX, axe in both themes)', () => {
  test('Paramètres with every mode shown, then one hidden, then the last mode left', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await expectNoViolations(page)

    await hideModes(page, [TransportMode.Train])
    await expectNoViolations(page)

    await hideModes(page, [TransportMode.Bus, TransportMode.Tram, TransportMode.Boat])
    await expect(modeToggle(page, t('mode.cableTransport'))).toHaveAttribute('aria-disabled', 'true')
    await expectNoViolations(page)
  })

  test('Paramètres with the "not kept" strip under the modes', async ({ page }) => {
    await seedStoredText(page, JSON.stringify({ schemaVersion: 1, accessToken, shownModes: knownTransportModes }))
    await refuseEveryStorageWrite(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await page.goto('/')
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await hideModes(page, [TransportMode.Train])

    await expect(page.locator('.message-strip')).toHaveText(t('modes.notKept'))
    await expectNoViolations(page)
  })

  test('the menu open over the nearby board', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openTheMenu(page)

    await expectNoViolations(page)
  })

  test('the menu open on Paramètres, its entry current', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await openTheMenu(page)

    await expect(menuEntry(page, t('settings.title'))).toHaveAttribute('aria-current', 'page')
    await expectNoViolations(page)
  })

  test('the menu open on the activation screen', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.state-title')).toHaveText(t('state.notActivated.title'))
    await openTheMenu(page)

    await expectNoViolations(page)
  })
})

test.describe('002 accessibility of the favourite star (FR-001, FR-002, FR-007, axe in both themes)', () => {
  test('the star of a stop board, unpressed then pressed', async ({ page }) => {
    await page.context().clearPermissions()
    await openStopBoardThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp')
    const star = favouriteToggle(stopHeader(page), 'Plainpalais')
    await expect(star).toHaveAttribute('aria-pressed', 'false')
    await expectNoViolations(page)

    await star.tap()
    await expect(star).toHaveAttribute('aria-pressed', 'true')
    await expectNoViolations(page)
  })

  test('the stars of the search results, one pressed and two not', async ({ page }) => {
    await openSearchResultsWithOneStarPressed(page)

    await expect(searchResultList(page).locator('[aria-pressed="false"]')).toHaveCount(2)
    await expectNoViolations(page)
  })

  test('a refused star, with its strip and its « ! »', async ({ page }) => {
    await openSearchWithARefusedStar(page)

    await expect(favouriteToggle(searchResultList(page), 'Plainpalais')).toHaveAttribute('aria-pressed', 'false')
    await expectNoViolations(page)
  })
})

const startScreenStates = [
  StartScreenState.StartWithFavourites,
  StartScreenState.StartEmpty,
  StartScreenState.StartRemovedMark,
  StartScreenState.StartUndoOffered,
  StartScreenState.FavouritesWithFavourites,
  StartScreenState.FavouritesEmpty,
]
const favouriteBoardStates = [StartScreenState.StopBoardFromStart, StartScreenState.StopBoardFromFavourites]

test.describe("002 accessibility of Page d'accueil, Favoris and a favourite's board (SC-006, FR-008, axe in both themes)", () => {
  for (const state of startScreenStates) {
    test(startScreenStateName(state), async ({ page }) => {
      await openStartScreenState(page, state)

      await expectNoViolations(page)
    })
  }

  for (const state of favouriteBoardStates) {
    test(`${startScreenStateName(state)}, then with the menu open`, async ({ page }) => {
      await openStartScreenState(page, state)
      await expectNoViolations(page)

      await openTheMenu(page)
      await expectNoViolations(page)
    })
  }
})

test.describe('002 accessibility of the hidden lines (FR-022, FR-023, AS-6.3, axe in both themes)', () => {
  test('Paramètres with two hidden lines, one absent from the board', async ({ page }) => {
    await openSettingsWithHiddenLines(page)

    await expectNoViolations(page)
  })

  test('the line strip unfolded under its row, the way to hide a line without a swipe', async ({ page }) => {
    await openTheLineStrip(page)

    await expectNoViolations(page)
  })

  test('the board notice naming a hidden line', async ({ page }) => {
    await openBelAirWithTram14Hidden(page)

    await expectNoViolations(page)
  })

  test('the card when every line is hidden, with « Afficher ces lignes »', async ({ page }) => {
    await openEveryLineHidden(page)

    await expectNoViolations(page)
  })

  test('a "by stop" group whose departures are all of hidden lines', async ({ page }) => {
    await openByStopWithTheStationLinesHidden(page)

    await expectNoViolations(page)
  })
})

test.describe('002 accessibility of Aide and À propos (FR-019, FR-020, SC-006, axe in both themes)', () => {
  test('Aide with every chapter closed', async ({ page }) => {
    await openTheBelAirBoard(page)
    await openHelpFromTheMenu(page)

    await expectNoViolations(page)
  })

  for (const title of helpChapterTitles) {
    test(`Aide with « ${title} » open`, async ({ page }) => {
      await openHelpWithChapter(page, title)

      await expectNoViolations(page)
    })
  }

  test('the menu open on Aide, its entry current', async ({ page }) => {
    await openTheBelAirBoard(page)
    await openHelpFromTheMenu(page)
    await openTheMenu(page)

    await expect(menuEntry(page, t('help.title'))).toHaveAttribute('aria-current', 'page')
    await expectNoViolations(page)
  })

  test('À propos with « Licences et crédits » closed', async ({ page }) => {
    await openTheBelAirBoard(page)
    await openAboutFromTheMenu(page)

    await expectNoViolations(page)
  })

  test('À propos with « Licences et crédits » open (006 FR-056a)', async ({ page }) => {
    await openTheBelAirBoard(page)
    await openAboutFromTheMenu(page)
    await openCredits(page)

    await expectNoViolations(page)
  })

  for (const licence of licences) {
    test(`À propos with « ${licenceTitle(licence)} » open`, async ({ page }) => {
      await openAboutWithLicence(page, licence)

      await expectNoViolations(page)
    })
  }
})
