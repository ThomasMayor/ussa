import { type FavouriteStop, never } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { stopDisplayName } from '../src/board/stop-name.ts'
import { announce } from '../src/i18n/announce.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import { expect, test } from './api-fixtures.ts'
import { heardSince, heardTexts, recordHeard, rows } from './announcements.ts'
import { messageStrip, plainpalaisFavourite } from './favourites.ts'
import {
  cornavinFavourite,
  editControl,
  favouriteNames,
  favouriteOpen,
  favouritesHeading,
  goHomeThroughTheHouse,
  moveDownControl,
  moveUpControl,
  openFavouritesFromTheMenu,
  openWithFavourites,
  removeControl,
  serveTheMorning,
  startEditing,
  startHeading,
  stopTitle,
  threeFavourites,
  undoControl,
  undoRow,
  vernierFavourite,
} from './start.ts'
import { controlStorageWrites, relaunch, setStorageWritesRefused, storedFavouriteStops, storedText } from './store.ts'

enum ListScreen {
  Start = 'Start',
  Favourites = 'Favourites',
}

const listScreens = [ListScreen.Start, ListScreen.Favourites]

function listScreenName(screen: ListScreen): string {
  switch (screen) {
    case ListScreen.Start:
      return "Page d'accueil"
    case ListScreen.Favourites:
      return 'Favoris'
    default:
      return never(screen)
  }
}

function listHeading(page: Page, screen: ListScreen): Locator {
  switch (screen) {
    case ListScreen.Start:
      return startHeading(page)
    case ListScreen.Favourites:
      return favouritesHeading(page)
    default:
      return never(screen)
  }
}

async function showTheList(page: Page, screen: ListScreen): Promise<void> {
  switch (screen) {
    case ListScreen.Start:
      await goHomeThroughTheHouse(page)
      return
    case ListScreen.Favourites:
      await openFavouritesFromTheMenu(page)
      return
    default:
      return never(screen)
  }
}

async function openTheList(page: Page, screen: ListScreen): Promise<void> {
  await openWithFavourites(page, threeFavourites)
  await expect(rows(page).first()).toBeVisible()
  await showTheList(page, screen)
  await expect(favouriteNames(page)).toHaveText(namesOf(threeFavourites))
}

function namesOf(favourites: readonly FavouriteStop[]): string[] {
  return favourites.map(({ name }) => stopDisplayName(name))
}

async function storedNames(page: Page): Promise<string[]> {
  return namesOf(await storedFavouriteStops(page))
}

function refusal(what: string): string {
  return t('refused.message', { what })
}

async function tapAndHear(page: Page, control: Locator, text: string): Promise<void> {
  const before = (await heardTexts(page)).length
  await control.tap()

  await expect.poll(() => heardSince(page, before)).toEqual([text])
}

function listItems(page: Page): Locator {
  return page.locator('ul.favourites-list > li')
}

const village = stopDisplayName(vernierFavourite.name)
const plainpalais = stopDisplayName(plainpalaisFavourite.name)
const cornavin = stopDisplayName(cornavinFavourite.name)

test.describe('002 US3 order and tidy the favourites (AS-3.1, AS-3.2, FR-006, FR-007, FR-008b)', () => {
  for (const screen of listScreens) {
    test(`AS-3.1 on ${listScreenName(screen)}: Retirer takes the favourite out at once, the undo row in its place with the focus on « Annuler », heard; « Annuler » puts it back at its place, the focus on it, heard`, async ({
      page,
    }) => {
      await recordHeard(page)
      await openTheList(page, screen)
      await startEditing(page)

      await tapAndHear(
        page,
        removeControl(page, village),
        announce(t('announce.favouriteRemovedUndo', { stop: village })),
      )

      await expect(favouriteNames(page)).toHaveText([plainpalais, cornavin])
      await expect(listItems(page).nth(1)).toHaveClass(/(^|\s)favourite-undo(\s|$)/)
      await expect(undoRow(page)).toContainText(t('favourites.undo.text', { stop: village }))
      await expect(undoControl(page, village)).toBeFocused()
      await expect.poll(() => storedNames(page)).toEqual([plainpalais, cornavin])

      await tapAndHear(page, undoControl(page, village), announce(t('announce.favouriteRestored', { stop: village })))

      await expect(favouriteNames(page)).toHaveText(namesOf(threeFavourites))
      await expect(undoRow(page)).toHaveCount(0)
      await expect(favouriteOpen(page, vernierFavourite)).toBeFocused()
      await expect.poll(() => storedNames(page)).toEqual(namesOf(threeFavourites))
    })

    test(`AS-3.1 on ${listScreenName(screen)}: the undo stays with no timer, until the next action on the list`, async ({
      page,
    }) => {
      await openTheList(page, screen)
      await startEditing(page)
      await removeControl(page, village).tap()
      await expect(undoRow(page)).toBeVisible()

      await page.clock.fastForward('30:00')

      await expect(undoRow(page)).toBeVisible()
      await moveDownControl(page, plainpalais).tap()
      await expect(undoRow(page)).toHaveCount(0)
      await expect(favouriteNames(page)).toHaveText([cornavin, plainpalais])
      await expect.poll(() => storedNames(page)).toEqual([cornavin, plainpalais])
    })

    test(`AS-3.1 on ${listScreenName(screen)}: the undo is gone once the rider leaves the screen and comes back`, async ({
      page,
    }) => {
      await openTheList(page, screen)
      await startEditing(page)
      await removeControl(page, village).tap()
      await expect(undoRow(page)).toBeVisible()

      await favouriteOpen(page, plainpalaisFavourite).tap()
      await expect(stopTitle(page)).toHaveText(plainpalais)
      await page.goBack()

      await expect(listHeading(page, screen)).toBeVisible()
      await expect(favouriteNames(page)).toHaveText([plainpalais, cornavin])
      await expect(undoRow(page)).toHaveCount(0)
      await expect(editControl(page)).toHaveAttribute('aria-pressed', 'false')
    })

    test(`AS-3.2 on ${listScreenName(screen)}: Monter and Descendre move a favourite without dragging, the focus on the same button, heard; no Monter on the first row nor Descendre on the last, a move to an end gives the focus to the other button; the order is kept after a relaunch`, async ({
      page,
    }) => {
      await recordHeard(page)
      await openTheList(page, screen)
      await startEditing(page)

      await tapAndHear(
        page,
        moveDownControl(page, plainpalais),
        announce(t('announce.favouriteMoved', { stop: plainpalais, position: numberText(2), count: numberText(3) })),
      )
      await expect(favouriteNames(page)).toHaveText([village, plainpalais, cornavin])
      await expect(moveDownControl(page, plainpalais)).toBeFocused()

      await tapAndHear(
        page,
        moveUpControl(page, cornavin),
        announce(t('announce.favouriteMoved', { stop: cornavin, position: numberText(2), count: numberText(3) })),
      )
      await expect(favouriteNames(page)).toHaveText([village, cornavin, plainpalais])
      await expect(moveUpControl(page, cornavin)).toBeFocused()

      await expect(moveUpControl(page, village)).toHaveCount(0)
      await expect(moveDownControl(page, plainpalais)).toHaveCount(0)
      await expect(listItems(page).first().locator('.favourite-edit-spacer')).toHaveCount(1)
      await expect(listItems(page).last().locator('.favourite-edit-spacer')).toHaveCount(1)

      await tapAndHear(
        page,
        moveUpControl(page, cornavin),
        announce(t('announce.favouriteMoved', { stop: cornavin, position: numberText(1), count: numberText(3) })),
      )
      await expect(favouriteNames(page)).toHaveText([cornavin, village, plainpalais])
      await expect(moveUpControl(page, cornavin)).toHaveCount(0)
      await expect(moveDownControl(page, cornavin)).toBeFocused()
      await expect.poll(() => storedNames(page)).toEqual([cornavin, village, plainpalais])

      const reopened = await relaunch(page, async (fresh) => {
        await serveTheMorning(fresh)
      })
      await expect(rows(reopened).first()).toBeVisible()
      await showTheList(reopened, screen)
      await expect(favouriteNames(reopened)).toHaveText([cornavin, village, plainpalais])
    })

    test(`FR-007 on ${listScreenName(screen)}: a refused remove, move and undo leave the list unchanged, the refusal shown and heard`, async ({
      page,
    }) => {
      await recordHeard(page)
      await controlStorageWrites(page)
      await openTheList(page, screen)
      await startEditing(page)
      await expect.poll(() => storedNames(page)).toEqual(namesOf(threeFavourites))
      await setStorageWritesRefused(page, true)
      const kept = await storedText(page)

      const removeRefused = refusal(t('refused.favouriteRemove', { stop: plainpalais }))
      await tapAndHear(page, removeControl(page, plainpalais), announce(removeRefused))
      await expect(messageStrip(page)).toHaveText(removeRefused)
      await expect(favouriteNames(page)).toHaveText(namesOf(threeFavourites))
      await expect(undoRow(page)).toHaveCount(0)

      const moveRefused = refusal(t('refused.favouriteMove', { stop: village }))
      await tapAndHear(page, moveDownControl(page, village), announce(moveRefused))
      await expect(messageStrip(page)).toHaveText(moveRefused)
      await expect(favouriteNames(page)).toHaveText(namesOf(threeFavourites))
      expect(await storedText(page)).toBe(kept)

      await setStorageWritesRefused(page, false)
      await tapAndHear(
        page,
        removeControl(page, village),
        announce(t('announce.favouriteRemovedUndo', { stop: village })),
      )
      await expect(undoRow(page)).toBeVisible()
      await expect.poll(() => storedNames(page)).toEqual([plainpalais, cornavin])
      await setStorageWritesRefused(page, true)

      const undoRefused = refusal(t('refused.favouriteRestore', { stop: village }))
      await tapAndHear(page, undoControl(page, village), announce(undoRefused))
      await expect(messageStrip(page)).toHaveText(undoRefused)
      await expect(favouriteNames(page)).toHaveText([plainpalais, cornavin])
      expect(await storedNames(page)).toEqual([plainpalais, cornavin])
    })
  }
})
