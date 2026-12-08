import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  fixtureGeneratedAt,
  NearbyFixture,
  nearbyBoardAsTheServerAnswers,
  nearbyBoardOf,
  openActivated,
  serveNearbyBoard,
  type NearbyRequest,
} from './api-fixtures.ts'
import { rows } from './announcements.ts'

export const meyrin = { mode: 'Tram', line: '14', destination: 'Meyrin-Gravière' }
export const ziplo = { mode: 'Tram', line: '15', destination: 'ZIPLO' }

interface RowLine {
  mode: string
  line: string
  destination: string
}

export function rowOpener(page: Page, row: RowLine): Locator {
  return page.getByRole('button', { name: t('line.open', row), exact: true })
}

export function lineHeading(page: Page, destination: string): Locator {
  return page.getByRole('heading', { level: 1, name: t('line.titleSpoken', { destination }) })
}

export function shownLineHeading(page: Page): Locator {
  return page.locator('main.line-screen').getByRole('heading', { level: 1 })
}

export function lineRows(page: Page): Locator {
  return page.locator('.line-row')
}

export async function openTheCornavinBelAirBoard(page: Page): Promise<NearbyRequest[]> {
  const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()

  return requests
}

export async function tapOutsideTheRowControls(row: Locator): Promise<void> {
  await row.locator('.way-out-times').first().tap()
}

export async function openTheMeyrinLine(page: Page): Promise<void> {
  await openTheCornavinBelAirBoard(page)
  await tapOutsideTheRowControls(rows(page).first())
  await expect(lineHeading(page, meyrin.destination)).toBeVisible()
}

export async function openTheCornavinBelAirBoardWithItsCoverage(
  page: Page,
  partialStopIds: readonly string[],
): Promise<void> {
  const fixture = NearbyFixture.CornavinBelAir
  await page.clock.install({ time: new Date(await fixtureGeneratedAt(fixture)) })
  const board = await nearbyBoardOf(fixture)
  await page.route('**/v1/nearby', async (route) => {
    await route.fulfill({ json: { ...nearbyBoardAsTheServerAnswers(route, board), partialStopIds } })
  })
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

export function lineStatus(page: Page): Locator {
  return page.locator('.line-header .stop-refresh')
}
