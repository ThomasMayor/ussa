import { never } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, StopBoardFixture, test } from './api-fixtures.ts'
import {
  holdGeolocationUntilReleased,
  openStopBoardThroughTheSearch,
  releaseGeolocation,
  rows,
  stateTitle,
} from './announcements.ts'
import { menuControl, menuEntry, menuPanel, openSettings, openTheMenu, settingsHeading, stopHeader } from './header.ts'
import { countGeolocationCalls, geolocationCalls } from './geolocation-calls.ts'
import { shownHistoryEntry } from './history.ts'
import { menuEntryNames, menuEntryNamesOn, MenuScreen, menuScreenName, openMenuScreen } from './menu-screens.ts'
import { apiRequestsOf, recordRequests } from './requests.ts'
import {
  editControl,
  favouriteNames,
  favouriteOpen,
  favouritesHeading,
  morningFavourites,
  nearbyChoice,
  openFavouritesFromTheMenu,
  openStartFromTheMenu,
  openWithFavourites,
  seedFavourites,
  startEditing,
  startHeading,
  storedReopenChoice,
  vernierFavourite,
} from './start.ts'
import { setTextSize } from './text-size.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'

enum MenuClosing {
  Escape = 'Escape',
  CloseControl = 'CloseControl',
  Back = 'Back',
}

const menuScreens = [
  MenuScreen.NearbyLive,
  MenuScreen.Locating,
  MenuScreen.LocationDenied,
  MenuScreen.OfflineCard,
  MenuScreen.Activation,
  MenuScreen.StopBoard,
  MenuScreen.Search,
  MenuScreen.Settings,
  MenuScreen.Start,
  MenuScreen.Favourites,
  MenuScreen.Help,
  MenuScreen.About,
]
const menuClosings = [MenuClosing.Escape, MenuClosing.CloseControl, MenuClosing.Back]

function closingName(closing: MenuClosing): string {
  switch (closing) {
    case MenuClosing.Escape:
      return 'Escape'
    case MenuClosing.CloseControl:
      return 'the close control'
    case MenuClosing.Back:
      return 'back'
    default:
      return never(closing)
  }
}

async function closeTheMenuBy(page: Page, closing: MenuClosing): Promise<void> {
  switch (closing) {
    case MenuClosing.Escape:
      await page.keyboard.press('Escape')
      return
    case MenuClosing.CloseControl:
      await menuControl(page).tap()
      return
    case MenuClosing.Back:
      await page.goBack()
      return
    default:
      return never(closing)
  }
}

async function reachableUnderTheMenu(page: Page): Promise<string[]> {
  return page.evaluate((menuControl) => {
    const focusable = 'button, a[href], input, select, textarea, [tabindex]'
    const control = document.querySelector(menuControl)
    const panel = document.getElementById(control?.getAttribute('aria-controls') ?? '')
    const screenParts = [...document.querySelectorAll('main > *')].filter((part) => part.tagName !== 'HEADER')
    const reachable = [...document.querySelectorAll<HTMLElement>(focusable), ...screenParts].filter(
      (element) => element !== control && panel?.contains(element) !== true && element.closest('[inert]') === null,
    )

    return reachable.map(
      (element) =>
        `${element.tagName.toLowerCase()} ${element.getAttribute('aria-label') ?? element.textContent.trim().slice(0, 40)}`,
    )
  }, focusMarkSelector(FocusMark.Menu))
}

async function expectTheMenuOpen(page: Page, screen: MenuScreen): Promise<void> {
  await expect(menuPanel(page).getByRole('button')).toHaveText(menuEntryNamesOn(screen))
  await expect(menuEntry(page, t('start.title'))).toBeFocused()
  await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'true')
  expect(await menuPanel(page).getAttribute('id')).toBe(await menuControl(page).getAttribute('aria-controls'))
  expect(await reachableUnderTheMenu(page)).toEqual([])
}

async function expectTheMenuClosedOn(page: Page, screenMark: Locator): Promise<void> {
  await expect(menuPanel(page)).toHaveCount(0)
  await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(menuControl(page)).toBeFocused()
  await expect(page.locator('[inert]')).toHaveCount(0)
  await expect(screenMark).toBeVisible()
  expect(await reachableUnderTheMenu(page)).not.toEqual([])
}

test.describe('002 US5 the app menu (AS-5.1, FR-017, design rules 9 and 10, "Focus and announcements")', () => {
  for (const screen of menuScreens) {
    test(`AS-5.1 on ${menuScreenName(screen)}: the menu control opens the entries with the focus on the first, the screen and the other header controls inert; ${menuClosings.map(closingName).join(', ')} close it, the focus back on the control and the screen unchanged`, async ({
      page,
    }) => {
      const screenMark = await openMenuScreen(page, screen)
      await expect(screenMark).toBeVisible()
      await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'false')

      for (const closing of menuClosings) {
        await openTheMenu(page)
        await expectTheMenuOpen(page, screen)

        await closeTheMenuBy(page, closing)
        await expectTheMenuClosedOn(page, screenMark)
      }
    })
  }

  for (const percent of [100, 104]) {
    test(`stays under the header and keeps its cross reachable when the first board replaces the locating card, at ${String(percent)} % (review E, I1)`, async ({
      page,
    }) => {
      await holdGeolocationUntilReleased(page)
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      await setTextSize(page, percent)
      await expect(page.locator('header.brand-header')).toBeVisible()
      await openTheMenu(page)

      await releaseGeolocation(page)
      await expect(page.locator('header.nearby-header')).toHaveCount(1)

      await expect
        .poll(() =>
          page.evaluate((menuControl) => {
            const panel = document.querySelector('nav.app-menu')
            const header = document.querySelector('main > header')
            const control = document.querySelector(menuControl)
            if (panel === null || header === null || control === null) {
              return false
            }

            const centre = control.getBoundingClientRect()
            const hit = document.elementFromPoint(centre.left + centre.width / 2, centre.top + centre.height / 2)
            const gap = Math.abs(panel.getBoundingClientRect().top - header.getBoundingClientRect().bottom)

            return gap < 1 && hit !== null && control.contains(hit)
          }, focusMarkSelector(FocusMark.Menu)),
        )
        .toBe(true)
      await menuControl(page).tap()
      await expect(menuPanel(page)).toHaveCount(0)
      await expect(menuControl(page)).toBeFocused()
    })
  }

  test("a reload with the menu open over the nearby board keeps the board with the menu closed, and back then shows the board once, then Page d'accueil, then leaves", async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openTheMenu(page)

    await page.reload()

    await expect(rows(page).first()).toBeVisible()
    await expect(menuPanel(page)).toHaveCount(0)
    await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('[inert]')).toHaveCount(0)

    await page.goBack()
    await expect(rows(page).first()).toBeVisible()
    await expect(menuPanel(page)).toHaveCount(0)
    await page.goBack()
    await expect(startHeading(page)).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL('about:blank')
  })

  test('a reload with the menu open over Paramètres keeps Paramètres with the menu closed, and back then shows Paramètres once before the board', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await openTheMenu(page)

    await page.reload()

    await expect(settingsHeading(page)).toBeVisible()
    await expect(menuPanel(page)).toHaveCount(0)
    await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'false')

    await page.goBack()
    await expect(settingsHeading(page)).toBeVisible()
    await expect(menuPanel(page)).toHaveCount(0)
    await page.goBack()
    await expect(rows(page).first()).toBeVisible()
    await expect(settingsHeading(page)).toHaveCount(0)
  })

  for (const entry of [t('start.title'), t('favourites.title'), t('settings.title')]) {
    test(`on the activation screen, ${entry} closes the menu and leaves the activation card shown, focused on its title, without a request or a position asked, and back leaves (FR-017)`, async ({
      page,
    }) => {
      await countGeolocationCalls(page)
      const recorded = recordRequests(page)
      await page.goto('/')
      const activationTitle = stateTitle(page, 1, t('state.notActivated.title'))
      await expect(activationTitle).toBeVisible()

      await openTheMenu(page)
      await menuEntry(page, entry).tap()

      await expect(menuPanel(page)).toHaveCount(0)
      await expect(activationTitle).toBeFocused()
      await expect(page.getByRole('heading', { level: 1, name: entry, exact: true })).toHaveCount(0)
      await expect(nearbyChoice(page)).toHaveCount(0)
      await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'false')
      expect(apiRequestsOf(recorded)).toEqual([])
      expect(await geolocationCalls(page)).toBe(0)

      await page.goBack()
      await expect(page).toHaveURL('about:blank')
    })
  }

  for (const entry of [t('help.title'), t('about.title')]) {
    test(`on the activation screen, ${entry} opens on its focused heading without a request or a position asked; back shows the activation card again with the focus on its menu control, and back again leaves (FR-017)`, async ({
      page,
    }) => {
      await countGeolocationCalls(page)
      const recorded = recordRequests(page)
      await page.goto('/')
      const activationTitle = stateTitle(page, 1, t('state.notActivated.title'))
      await expect(activationTitle).toBeVisible()

      await openTheMenu(page)
      await expect(menuPanel(page).getByRole('button')).toHaveText(menuEntryNames)
      await menuEntry(page, entry).tap()

      await expect(page.getByRole('heading', { level: 1, name: entry, exact: true })).toBeFocused()
      await expect(menuPanel(page)).toHaveCount(0)
      await expect(activationTitle).toHaveCount(0)

      await page.goBack()
      await expect(activationTitle).toBeVisible()
      await expect(menuControl(page)).toBeFocused()
      expect(apiRequestsOf(recorded)).toEqual([])
      expect(await geolocationCalls(page)).toBe(0)

      await page.goBack()
      await expect(page).toHaveURL('about:blank')
    })
  }
})

async function listControlNames(page: Page): Promise<string[]> {
  return page
    .locator('section.favourites')
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent.trim()))
}

test.describe("002 US5 Page d'accueil and Favoris from the menu (AS-5.5, AS-5.6, FR-017a, SC-007)", () => {
  test("AS-5.6: menu, then Page d'accueil, opens the start screen on its h1 with the stops nearby and the favourites, at the root of the history", async ({
    page,
  }) => {
    await openWithFavourites(page, morningFavourites)
    await expect(rows(page).first()).toBeVisible()

    await openTheMenu(page)
    await menuEntry(page, t('start.title')).tap()

    await expect(startHeading(page)).toBeFocused()
    await expect(menuPanel(page)).toHaveCount(0)
    await expect(nearbyChoice(page)).toBeVisible()
    await expect(favouriteNames(page)).toHaveText(['Plainpalais', 'village'])
    expect((await shownHistoryEntry(page))?.depth).toBe(0)
  })

  test('AS-5.5: menu, then Favoris, shows the list of the start screen with the same controls; a favourite picked there opens its board, the reopen board once it answers', async ({
    page,
  }) => {
    await openWithFavourites(page, morningFavourites)
    await expect(rows(page).first()).toBeVisible()
    await openStartFromTheMenu(page)
    await startEditing(page)
    const startControls = await listControlNames(page)
    const startNames = await favouriteNames(page).allTextContents()

    await openFavouritesFromTheMenu(page)
    await expect(editControl(page)).toHaveAttribute('aria-pressed', 'false')
    await startEditing(page)

    expect(await favouriteNames(page).allTextContents()).toEqual(startNames)
    expect(await listControlNames(page)).toEqual(startControls)
    await expect(nearbyChoice(page)).toHaveCount(0)

    await favouriteOpen(page, vernierFavourite).tap()

    await expect(stopHeader(page).getByRole('heading', { level: 1 })).toHaveText('village')
    await expect(rows(page).first()).toBeVisible()
    await expect.poll(() => storedReopenChoice(page)).toBe(vernierFavourite.id)
  })

  test('back from Favoris returns to the board it was opened from, the focus on its menu control', async ({ page }) => {
    await openWithFavourites(page, morningFavourites)
    await expect(rows(page).first()).toBeVisible()
    await openFavouritesFromTheMenu(page)

    await page.goBack()

    await expect(favouritesHeading(page)).toHaveCount(0)
    await expect(rows(page).first()).toBeVisible()
    await expect(menuControl(page)).toBeFocused()
  })

  test("SC-007: from a stop board opened through the search, Page d'accueil and then Favoris each open in 2 taps", async ({
    page,
  }) => {
    await page.context().clearPermissions()
    await seedFavourites(page, morningFavourites)
    await openStopBoardThroughTheSearch(page, StopBoardFixture.VernierVillage, 'vernier')

    await menuControl(page).tap()
    await menuEntry(page, t('start.title')).tap()
    await expect(startHeading(page)).toBeFocused()

    await menuControl(page).tap()
    await menuEntry(page, t('favourites.title')).tap()
    await expect(favouritesHeading(page)).toBeFocused()
  })
})
