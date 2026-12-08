import {
  type ClientStore,
  defaultClientStore,
  type FavouriteStop,
  never,
  type StartChoice,
  StartChoiceKind,
  TransportMode,
} from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  accessToken,
  expect,
  NearbyFixture,
  networkFailureAnswer,
  type NearbyRequest,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
} from './api-fixtures.ts'
import { stopDisplayName } from '../src/board/stop-name.ts'
import { rows } from './announcements.ts'
import { plainpalaisFavourite } from './favourites.ts'
import { nearbyHeader, stopHeader } from './header.ts'
import { readStoredClientStore, relaunch, seedClientStore, stopEntriesOf } from './store.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'

export const cornavinFavourite: FavouriteStop = {
  id: 'ch:1:sloid:87057',
  name: 'Genève, gare Cornavin',
  modes: [TransportMode.Bus, TransportMode.Tram],
  removedFromStopList: false,
}

export const vernierFavourite: FavouriteStop = {
  id: 'ch:1:sloid:93177',
  name: 'Vernier, village',
  modes: [TransportMode.Bus],
  removedFromStopList: false,
}

export const goneFavourite: FavouriteStop = {
  id: 'ch:1:sloid:99999',
  name: 'Genève, Disparu',
  modes: [TransportMode.Bus],
  removedFromStopList: false,
}

export const morningFavourites: readonly FavouriteStop[] = [plainpalaisFavourite, vernierFavourite]

export const threeFavourites: readonly FavouriteStop[] = [plainpalaisFavourite, vernierFavourite, cornavinFavourite]

export const thirtyFavourites: readonly FavouriteStop[] = Array.from({ length: 30 }, (_, index) => ({
  id: `ch:1:sloid:${String(90001 + index)}`,
  name: `Genève, Arrêt numéro ${String(index + 1)} de la longue liste`,
  modes: [TransportMode.Bus, TransportMode.Tram],
  removedFromStopList: false,
}))

export function favouriteChoice(favourite: FavouriteStop): StartChoice {
  return { kind: StartChoiceKind.Favourite, stopId: favourite.id }
}

export function storeOf(favourites: readonly FavouriteStop[], startChoice?: StartChoice): ClientStore {
  return {
    ...defaultClientStore(),
    accessToken,
    favourites: stopEntriesOf(favourites),
    ...(startChoice === undefined ? {} : { startChoice }),
  }
}

export async function seedFavourites(
  page: Page,
  favourites: readonly FavouriteStop[],
  startChoice?: StartChoice,
): Promise<void> {
  await seedClientStore(page, storeOf(favourites, startChoice))
}

export async function serveTheMorning(page: Page): Promise<NearbyRequest[]> {
  const nearbyRequests = await serveNearbyBoard(page, NearbyFixture.CornavinStations)
  await serveStops(page, [StopBoardFixture.Plainpalais, StopBoardFixture.VernierVillage], { installClock: false })

  return nearbyRequests
}

export async function openWithFavourites(
  page: Page,
  favourites: readonly FavouriteStop[],
  startChoice?: StartChoice,
): Promise<NearbyRequest[]> {
  await seedFavourites(page, favourites, startChoice)
  const nearbyRequests = await serveTheMorning(page)
  await page.goto('/')

  return nearbyRequests
}

export async function storedReopenChoice(page: Page): Promise<string | undefined> {
  const choice = (await readStoredClientStore(page)).startChoice

  switch (choice?.kind) {
    case undefined:
      return undefined
    case StartChoiceKind.Nearby:
      return StartChoiceKind.Nearby
    case StartChoiceKind.Favourite:
      return choice.stopId
    case StartChoiceKind.Place:
      return choice.placeId
    default:
      return never(choice)
  }
}

export async function keptFavouriteBoardStop(page: Page): Promise<string | undefined> {
  const choice = (await readStoredClientStore(page)).startChoice

  return choice?.kind === StartChoiceKind.Favourite ? choice.board?.stops[0].id : undefined
}

export function stopTitle(page: Page): Locator {
  return stopHeader(page).getByRole('heading', { level: 1 })
}

export async function goHomeThroughTheHouse(page: Page): Promise<void> {
  await homeLead(page).tap()
  await expect(startHeading(page)).toBeVisible()
}

export async function expectTheNearbyBoard(page: Page): Promise<void> {
  await expect(nearbyHeader(page)).toBeVisible()
  await expect(rows(page).first()).toBeVisible()
  await expect(stopHeader(page)).toHaveCount(0)
}

export async function expectTheStopBoardOf(page: Page, favourite: FavouriteStop): Promise<void> {
  await expect(stopTitle(page)).toHaveText(stopDisplayName(favourite.name))
  await expect(rows(page).first()).toBeVisible()
}

export async function openTheMorningBoard(page: Page): Promise<void> {
  await openWithFavourites(page, morningFavourites)
  await expectTheNearbyBoard(page)
}

export async function relaunchOnline(page: Page): Promise<Page> {
  return relaunch(page, async (fresh) => {
    await serveTheMorning(fresh)
  })
}

export function startHeading(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('start.title'), exact: true })
}

export function favouritesHeading(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('favourites.title'), exact: true })
}

export function nearbyChoice(page: Page): Locator {
  return page.locator(`main.start-screen ${focusMarkSelector(FocusMark.NearbyChoice)}`)
}

export function favouriteOpens(page: Page): Locator {
  return page.locator('ul.favourites-list button.favourite-open')
}

export function favouriteOpen(page: Page, favourite: FavouriteStop): Locator {
  return favouriteOpens(page).and(page.locator(`[data-favourite-id="${favourite.id}"]`))
}

export function favouriteNames(page: Page): Locator {
  return favouriteOpens(page).locator('.search-result-name')
}

export function removedMark(page: Page, favourite: FavouriteStop): Locator {
  return favouriteOpen(page, favourite).locator('.favourite-removed-mark')
}

export function editControl(page: Page): Locator {
  return page.getByRole('button', { name: t('favourites.edit'), exact: true })
}

export function moveUpControl(page: Page, stop: string): Locator {
  return page.getByRole('button', { name: t('favourites.moveUp', { stop }), exact: true })
}

export function moveDownControl(page: Page, stop: string): Locator {
  return page.getByRole('button', { name: t('favourites.moveDown', { stop }), exact: true })
}

export function removeControl(page: Page, stop: string): Locator {
  return page.getByRole('button', { name: t('favourites.remove', { stop }), exact: true })
}

export function undoRow(page: Page): Locator {
  return page.locator('ul.favourites-list li.favourite-undo')
}

export function undoControl(page: Page, stop: string): Locator {
  return page.getByRole('button', { name: t('favourites.undo.name', { stop }), exact: true })
}

export function emptyFavouritesTitle(page: Page): Locator {
  return page.locator('.state-title', { hasText: t('favourites.empty.title') })
}

export function homeLead(page: Page): Locator {
  return page.locator('header.board-header button.home-lead')
}

export function homeControl(page: Page): Locator {
  return page.locator('header.board-header button.home-control')
}

export async function startEditing(page: Page): Promise<void> {
  await editControl(page).tap()
  await expect(editControl(page)).toHaveAttribute('aria-pressed', 'true')
}

export async function openStartFromTheMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('menu.open'), exact: true }).tap()
  await page
    .getByRole('navigation', { name: t('menu.open'), exact: true })
    .getByRole('button', { name: t('start.title'), exact: true })
    .tap()
  await expect(startHeading(page)).toBeFocused()
}

export async function openFavouritesFromTheMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('menu.open'), exact: true }).tap()
  await page
    .getByRole('navigation', { name: t('menu.open'), exact: true })
    .getByRole('button', { name: t('favourites.title'), exact: true })
    .tap()
  await expect(favouritesHeading(page)).toBeFocused()
}

export async function pageTime(page: Page): Promise<number> {
  return page.evaluate(() => Date.now())
}

async function goOffline(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  })
  await page.route('**/v1/**', networkFailureAnswer)
}

export async function relaunchOffline(page: Page, millisecondsLater: number): Promise<Page> {
  const time = (await pageTime(page)) + millisecondsLater

  return relaunch(page, async (fresh) => {
    await goOffline(fresh)
    await fresh.clock.install({ time: new Date(time) })
  })
}
