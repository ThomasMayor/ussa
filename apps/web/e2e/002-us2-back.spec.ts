import { never } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect, test } from './api-fixtures.ts'
import { searchField, searchResults } from './announcements.ts'
import { menuControl, menuEntry, nearbyHeaderSearch, stopHeader } from './header.ts'
import { shownHistoryEntry } from './history.ts'
import {
  expectTheNearbyBoard,
  expectTheStopBoardOf,
  favouriteChoice,
  favouriteOpen,
  favouritesHeading,
  goHomeThroughTheHouse,
  homeControl,
  homeLead,
  morningFavourites,
  nearbyChoice,
  openFavouritesFromTheMenu,
  openTheMorningBoard,
  openWithFavourites,
  relaunchOnline,
  startHeading,
  vernierFavourite,
} from './start.ts'

async function expectStartAtTheRoot(page: Page): Promise<void> {
  await expect(startHeading(page)).toBeVisible()
  expect((await shownHistoryEntry(page))?.depth).toBe(0)
}

function backChevron(page: Page) {
  return stopHeader(page).getByRole('button', { name: t('board.back'), exact: true })
}

enum LaunchBoard {
  Nearby = 'Nearby',
  Favourite = 'Favourite',
}

function launchBoardName(board: LaunchBoard): string {
  switch (board) {
    case LaunchBoard.Nearby:
      return 'the nearby board'
    case LaunchBoard.Favourite:
      return "a favourite's board"
    default:
      return never(board)
  }
}

async function launchOn(page: Page, board: LaunchBoard): Promise<void> {
  switch (board) {
    case LaunchBoard.Nearby:
      await openTheMorningBoard(page)
      return
    case LaunchBoard.Favourite:
      await openWithFavourites(page, morningFavourites, favouriteChoice(vernierFavourite))
      await expectTheStopBoardOf(page, vernierFavourite)
      return
    default:
      return never(board)
  }
}

async function expectTheLaunchBoard(page: Page, board: LaunchBoard): Promise<void> {
  switch (board) {
    case LaunchBoard.Nearby:
      await expectTheNearbyBoard(page)
      return
    case LaunchBoard.Favourite:
      await expectTheStopBoardOf(page, vernierFavourite)
      return
    default:
      return never(board)
  }
}

async function expectTheFocusOnTheLaunchChoice(page: Page, board: LaunchBoard): Promise<void> {
  switch (board) {
    case LaunchBoard.Nearby:
      await expect(nearbyChoice(page)).toBeFocused()
      return
    case LaunchBoard.Favourite:
      await expect(favouriteOpen(page, vernierFavourite)).toBeFocused()
      return
    default:
      return never(board)
  }
}

test.describe("002 US2 Page d'accueil at the root of the back history (FR-008c, design decisions 1 and 2)", () => {
  test("back from the launch nearby board shows Page d'accueil, the focus on « Arrêts autour de moi »; its house does the same", async ({
    page,
  }) => {
    await openTheMorningBoard(page)

    await page.goBack()
    await expectStartAtTheRoot(page)
    await expect(nearbyChoice(page)).toBeFocused()

    await nearbyChoice(page).tap()
    await expectTheNearbyBoard(page)
    await homeLead(page).tap()
    await expectStartAtTheRoot(page)
    await expect(nearbyChoice(page)).toBeFocused()
  })

  test("a favourite's board opened from Page d'accueil has the house as its back: back and the house both return onto that favourite", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await goHomeThroughTheHouse(page)
    await favouriteOpen(page, vernierFavourite).tap()
    await expectTheStopBoardOf(page, vernierFavourite)
    await expect(backChevron(page)).toHaveCount(0)

    await page.goBack()
    await expectStartAtTheRoot(page)
    await expect(favouriteOpen(page, vernierFavourite)).toBeFocused()

    await favouriteOpen(page, vernierFavourite).tap()
    await expectTheStopBoardOf(page, vernierFavourite)
    await homeLead(page).tap()
    await expectStartAtTheRoot(page)
    await expect(favouriteOpen(page, vernierFavourite)).toBeFocused()
  })

  test("a favourite's board opened from Favoris keeps its chevron back onto the favourite, and its own house opens Page d'accueil on its h1", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await openFavouritesFromTheMenu(page)
    await favouriteOpen(page, vernierFavourite).tap()
    await expectTheStopBoardOf(page, vernierFavourite)
    await expect(homeLead(page)).toHaveCount(0)

    await backChevron(page).tap()
    await expect(favouritesHeading(page)).toBeVisible()
    await expect(favouriteOpen(page, vernierFavourite)).toBeFocused()

    await favouriteOpen(page, vernierFavourite).tap()
    await expectTheStopBoardOf(page, vernierFavourite)
    await homeControl(page).tap()
    await expectStartAtTheRoot(page)
    await expect(startHeading(page)).toBeFocused()
  })

  test("a favourite's board opened from the search offers no direct way; the menu's Page d'accueil serves, on its h1", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await nearbyHeaderSearch(page).tap()
    await searchField(page).fill('vernier')
    await searchResults(page).first().tap()
    await expectTheStopBoardOf(page, vernierFavourite)

    await expect(homeLead(page)).toHaveCount(0)
    await expect(homeControl(page)).toHaveCount(0)
    await expect(backChevron(page)).toBeVisible()
    await menuControl(page).tap()
    await menuEntry(page, t('start.title')).tap()

    await expectStartAtTheRoot(page)
    await expect(startHeading(page)).toBeFocused()
  })

  for (const board of [LaunchBoard.Favourite, LaunchBoard.Nearby]) {
    test(`after a relaunch on ${launchBoardName(board)}, back shows Page d'accueil on the choice of the launch, and a second back leaves the app`, async ({
      page,
    }) => {
      await launchOn(page, board)
      const reopened = await relaunchOnline(page)
      await expectTheLaunchBoard(reopened, board)

      await reopened.goBack()
      await expectStartAtTheRoot(reopened)
      await expectTheFocusOnTheLaunchChoice(reopened, board)

      await reopened.goBack()
      await expect(reopened).toHaveURL('about:blank')
    })
  }

  test("Page d'accueil from the menu at depth 3 goes back to the root without growing the history, and back from it leaves the app", async ({
    page,
  }) => {
    await openTheMorningBoard(page)
    await nearbyHeaderSearch(page).tap()
    await searchField(page).fill('vernier')
    await searchResults(page).first().tap()
    await expectTheStopBoardOf(page, vernierFavourite)
    expect((await shownHistoryEntry(page))?.depth).toBe(3)
    const entriesBefore = await page.evaluate(() => history.length)

    await menuControl(page).tap()
    await menuEntry(page, t('start.title')).tap()
    await expectStartAtTheRoot(page)
    await expect(startHeading(page)).toBeFocused()
    expect(await page.evaluate(() => history.length)).toBe(entriesBefore + 1)
    await menuControl(page).tap()
    await menuEntry(page, t('start.title')).tap()

    await expect(startHeading(page)).toBeFocused()
    expect((await shownHistoryEntry(page))?.depth).toBe(0)
    await page.goBack()
    await expect(page).toHaveURL('about:blank')
  })
})
