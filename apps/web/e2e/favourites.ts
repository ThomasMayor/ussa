import { type FavouriteStop, TransportMode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { accessToken, expect, openActivated, serveStops, StopBoardFixture } from './api-fixtures.ts'
import { cardAction, searchField, searchResultList, searchResults } from './announcements.ts'
import { refuseEveryStorageWrite, seedStoredText } from './store.ts'

export const plainpalaisFavourite: FavouriteStop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  modes: [TransportMode.Bus, TransportMode.Tram],
  removedFromStopList: false,
}

export function favouriteToggle(scope: Page | Locator, stop: string): Locator {
  return scope.getByRole('button', { name: t('favourites.toggle', { stop }), exact: true })
}

export function refusedMark(star: Locator): Locator {
  return star.locator('.favourite-toggle-refused')
}

export function messageStrip(page: Page): Locator {
  return page.locator('.message-strip')
}

export async function searchFromTheCard(page: Page, query: string): Promise<void> {
  await cardAction(page, t('search.placeholder')).tap()
  await searchField(page).fill(query)
  await expect(searchResults(page).first()).toBeVisible()
}

export async function openSearchResults(page: Page, boards: readonly StopBoardFixture[], query: string): Promise<void> {
  await page.context().clearPermissions()
  await serveStops(page, boards, { installClock: true })
  await openActivated(page)
  await searchFromTheCard(page, query)
}

export async function openSearchResultsWithEveryWriteRefused(
  page: Page,
  boards: readonly StopBoardFixture[],
  query: string,
  favourites: readonly FavouriteStop[],
): Promise<string> {
  const seeded = JSON.stringify({ schemaVersion: 1, accessToken, favourites })
  await page.context().clearPermissions()
  await seedStoredText(page, seeded)
  await refuseEveryStorageWrite(page)
  await serveStops(page, boards, { installClock: true })
  await page.goto('/')
  await searchFromTheCard(page, query)

  return seeded
}

export async function openSearchResultsWithOneStarPressed(page: Page): Promise<void> {
  await openSearchResults(
    page,
    [StopBoardFixture.Plainpalais, StopBoardFixture.CornavinTpg, StopBoardFixture.VernierVillage],
    'ge',
  )
  await expect(searchResults(page)).toHaveCount(3)
  const star = favouriteToggle(searchResultList(page), 'Plainpalais')
  await star.tap()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
}

export async function openSearchWithARefusedStar(page: Page): Promise<void> {
  await openSearchResultsWithEveryWriteRefused(page, [StopBoardFixture.Plainpalais], 'plainp', [])
  const star = favouriteToggle(searchResultList(page), 'Plainpalais')
  await star.tap()
  await expect(messageStrip(page)).toBeVisible()
  await expect(refusedMark(star)).toBeVisible()
}
