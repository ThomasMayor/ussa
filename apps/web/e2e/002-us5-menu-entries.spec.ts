import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import { stopBoardAnnouncementOf } from '../src/states/state-copy.ts'
import { expect, test } from './api-fixtures.ts'
import { heard, recordHeard, waitForFrames } from './announcements.ts'
import { changeAModeInThreeTaps, menuControl, menuEntry, menuPanel } from './header.ts'
import { currentMenuEntryOf, menuEntryNamesOn, MenuScreen, menuScreenName, openMenuScreen } from './menu-screens.ts'

const everyScreen = [
  MenuScreen.NearbyLive,
  MenuScreen.StopBoard,
  MenuScreen.Search,
  MenuScreen.Start,
  MenuScreen.Favourites,
  MenuScreen.Settings,
  MenuScreen.Help,
  MenuScreen.About,
]
const screensAddedAfterG8 = [MenuScreen.Start, MenuScreen.Favourites, MenuScreen.Help, MenuScreen.About]
const helpAndAbout = [t('help.title'), t('about.title')]
const heardOnTheMenu = `button:${t('menu.open')}`
const backAnnouncements = [
  { screen: MenuScreen.NearbyLive, entry: t('help.title'), said: announce(t('announce.board')) },
  { screen: MenuScreen.StopBoard, entry: t('about.title'), said: stopBoardAnnouncementOf('Genève, gare Cornavin') },
  { screen: MenuScreen.Search, entry: t('help.title'), said: announce(t('announce.searchOpen')) },
]

function screenHeading(page: Page, title: string): Locator {
  return page.getByRole('heading', { level: 1, name: title, exact: true })
}

async function expectTheEntries(page: Page, screen: MenuScreen, current: string | undefined): Promise<void> {
  await expect(menuPanel(page).getByRole('button')).toHaveText(menuEntryNamesOn(screen))
  await expect(menuPanel(page).locator('[aria-current="page"]')).toHaveText(current === undefined ? [] : [current])
}

test.describe('002 US5 the five menu entries from every screen, Aide and À propos in 2 taps (FR-017, SC-007, focus table)', () => {
  for (const screen of everyScreen) {
    test(`from ${menuScreenName(screen)}: the menu lists Page d'accueil, Favoris, Paramètres, Aide and À propos in order; Aide, then À propos, opens in 2 taps on its focused heading, and back returns to ${menuScreenName(screen)} with the focus on its menu control`, async ({
      page,
    }) => {
      const screenMark = await openMenuScreen(page, screen)
      await expect(screenMark).toBeVisible()
      const current = currentMenuEntryOf(screen)

      for (const entry of helpAndAbout) {
        await menuControl(page).tap()
        await expectTheEntries(page, screen, current)

        await menuEntry(page, entry).tap()

        await expect(screenHeading(page, entry)).toBeFocused()
        await expect(menuPanel(page)).toHaveCount(0)
        if (entry === current) {
          continue
        }

        await page.goBack()
        await expect(screenHeading(page, entry)).toHaveCount(0)
        await expect(screenMark).toBeVisible()
        await expect(menuControl(page)).toBeFocused()
      }
    })
  }

  for (const { screen, entry, said } of backAnnouncements) {
    test(`back from ${entry} to ${menuScreenName(screen)} focuses its menu control and says « ${said} » (focus table)`, async ({
      page,
    }) => {
      await recordHeard(page)
      const screenMark = await openMenuScreen(page, screen)
      await menuControl(page).tap()
      await menuEntry(page, entry).tap()
      await expect(screenHeading(page, entry)).toBeFocused()
      await waitForFrames(page)
      const heardBefore = (await heard(page)).length

      await page.goBack()

      await expect(screenMark).toBeVisible()
      await expect(menuControl(page)).toBeFocused()
      await waitForFrames(page)
      await expect
        .poll(async () => (await heard(page)).slice(heardBefore))
        .toEqual([{ text: said, focus: heardOnTheMenu }])
    })
  }

  for (const screen of screensAddedAfterG8) {
    test(`SC-007 the modes change in 3 taps from ${menuScreenName(screen)} (menu, Paramètres, the mode)`, async ({
      page,
    }) => {
      await openMenuScreen(page, screen)

      await changeAModeInThreeTaps(page)
    })
  }
})
