import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import { searchResults } from './announcements.ts'
import { Face, loadedWeights, shippedWeights, serveFallbackFace, watchFaces } from './fonts.ts'
import { backFromSettings, menuPanel, openSettings, openTheMenu } from './header.ts'
import { holdTheTime } from './large-text-screens.ts'
import { targetsSmallerThanMinimum } from './targets.ts'
import { setTextSize } from './text-size.ts'

function rows(page: Page) {
  return page.getByRole('list', { name: t('board.departures') }).getByRole('listitem')
}

test.describe('Targets at the smallest system text size (T131, Round 3: max(48px, …) floors)', () => {
  test('every target of the nearby board, its open menu, Paramètres and the by-stop view is at least 48 × 48 px at 85 %', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await setTextSize(page, 85)

    expect(await targetsSmallerThanMinimum(page)).toEqual([])
    await openTheMenu(page)
    expect(await targetsSmallerThanMinimum(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(menuPanel(page)).toHaveCount(0)
    await openSettings(page)
    expect(await targetsSmallerThanMinimum(page)).toEqual([])
    await backFromSettings(page)
    await page.getByRole('button', { name: t('board.view.byStop') }).tap()
    expect(await targetsSmallerThanMinimum(page)).toEqual([])
  })

  test('every target of the search and of a stop board is at least 48 × 48 px at 85 %', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: false })
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await setTextSize(page, 85)
    await holdTheTime(page)

    await page.getByRole('button', { name: t('search.placeholder'), exact: true }).tap()
    await page.getByRole('searchbox', { name: t('search.placeholder') }).fill('cornavin')
    await expect(searchResults(page).first()).toBeVisible()
    expect(await targetsSmallerThanMinimum(page)).toEqual([])
    await searchResults(page).first().tap()
    await expect(rows(page).first()).toBeVisible()
    expect(await targetsSmallerThanMinimum(page)).toEqual([])
  })

  test('every target of the no-stop screen is at least 48 × 48 px at 85 %', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await expect(page.getByRole('button', { name: t('state.action.widen', { radius: '600' }) })).toBeVisible()
    await setTextSize(page, 85)

    expect(await targetsSmallerThanMinimum(page)).toEqual([])
  })
})

test.describe('The shipped face (T131, research R17, decision 32)', () => {
  test('the board renders with the four weights of the renamed Saira subset', async ({ page }) => {
    const faces = watchFaces(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    expect(await loadedWeights(page)).toEqual(shippedWeights)
    expect(faces.served().length).toBeGreaterThan(0)
    expect(new Set(faces.served())).toEqual(new Set([Face.Shipped]))
  })

  test('the fallback route serves the Roboto reference in place of the shipped face', async ({ page }) => {
    const faces = watchFaces(page)
    await serveFallbackFace(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    expect(await loadedWeights(page)).toEqual(shippedWeights)
    expect(new Set(faces.served())).toEqual(new Set([Face.Fallback]))
  })
})

test.describe('A wide screen (hand test, 2026-11-23; 006 FR-034a)', () => {
  test.use({ viewport: { width: 1912, height: 560 }, isMobile: false, hasTouch: true })

  test('keeps a card in a centred column within the width of reading, with the rings drawn as on a phone', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await expect(page.locator('.state-title')).toHaveText(t('state.noStopNearby.title', { radius: '300' }))

    const column = await page.locator('.state-card').evaluate((card) => {
      const box = card.getBoundingClientRect()

      return { width: box.width, leftGap: box.left, rightGap: window.innerWidth - box.right }
    })
    const rings = await page.locator('.radius-rings-in-card').evaluate((box) => box.getBoundingClientRect().width)

    expect(column.width).toBeLessThanOrEqual(512)
    expect(Math.abs(column.leftGap - column.rightGap)).toBeLessThanOrEqual(1)
    expect(rings).toBeLessThan(column.width)
  })
})
