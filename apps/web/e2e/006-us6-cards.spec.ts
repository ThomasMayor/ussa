import { ApiErrorCode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { cardTitle, headerSearch, pickStopThroughTheSearch, searchField, waitForFrames } from './announcements.ts'
import {
  controlStopSearches,
  expect,
  failNearbyRequestsWithStatus,
  failureAnswer,
  NearbyFixture,
  openActivated,
  serveFreshEmptyStopBoards,
  serveNearbyBoard,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import { openSettings } from './header.ts'
import { setScreenInsets } from './insets.ts'
import { phoneInLandscape, phoneInPortrait, type ScreenSize, tabletInLandscape } from './landscape.ts'
import {
  type Box,
  boxOf,
  mapCanvas,
  mapEntryPattern,
  mapTestTimeoutMilliseconds,
  openTheBoardWithTheMap,
} from './map.ts'
import { serveMap } from './map-fixtures.ts'
import {
  emptyFavouritesTitle,
  openFavouritesFromTheMenu,
  openStartFromTheMenu,
  openWithFavourites,
  storeOf,
} from './start.ts'
import { seedClientStore } from './store.ts'
import { setTextSize } from './text-size.ts'
import { alsoOnWebkit } from './webkit-tags.ts'

const readingWidth = 32 * 16
const sideInsets = { top: 0, right: 47, bottom: 21, left: 47 }
const serverFailure = { status: 500, body: { error: { code: ApiErrorCode.ServerError, message: 'Server error' } } }

function card(page: Page): Locator {
  return page.locator('.state-card')
}

function ways(page: Page): Locator {
  return page.locator('.state-actions')
}

function isBeside(first: Box, second: Box): boolean {
  return second.x >= first.x + first.width && Math.abs(second.y - first.y) < 1
}

async function expectAReadableCentredCard(page: Page, { width }: ScreenSize): Promise<void> {
  const box = await boxOf(card(page))

  expect(box.width).toBeLessThanOrEqual(readingWidth)
  expect(box.x).toBeCloseTo(width - box.x - box.width, 0)
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US6 the message cards in landscape (FR-034a, design evaluation rule 19)', () => {
  test('a card with nothing to do keeps the width of reading, centred', { tag: alsoOnWebkit }, async ({ page }) => {
    await page.context().clearPermissions()
    await pickStopThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp', () =>
      serveFreshEmptyStopBoards(page, StopBoardFixture.Plainpalais),
    )
    await expect(cardTitle(page)).toHaveText(t('state.emptyStopBoard.title'))
    await page.setViewportSize(phoneInLandscape)
    await waitForFrames(page)

    await expect(ways(page)).toHaveCount(0)
    await expectAReadableCentredCard(page, phoneInLandscape)
  })

  test('the search splits its failure and its retry, and shows « no result » at the width of reading', async ({
    page,
  }) => {
    await openWithFavourites(page, [])
    const searches = await controlStopSearches(page)
    searches.failWith(failureAnswer(serverFailure))
    await headerSearch(page).tap()
    await page.setViewportSize(phoneInLandscape)
    await searchField(page).fill('cornavin')
    await expect(cardTitle(page)).toHaveText(t('search.failed.title'))
    expect(isBeside(await boxOf(card(page)), await boxOf(ways(page)))).toBe(true)

    searches.answerFromTheStopList()
    await searchField(page).fill('zzzzzz')
    await expect(ways(page)).toHaveCount(0)
    await expect(card(page)).toBeVisible()
    await expectAReadableCentredCard(page, phoneInLandscape)
  })

  test('Favoris without a favourite splits, the Page d’accueil does not', async ({ page }) => {
    await page.setViewportSize(phoneInLandscape)
    await openWithFavourites(page, [])
    await openFavouritesFromTheMenu(page)
    await expect(emptyFavouritesTitle(page)).toBeVisible()
    expect(isBeside(await boxOf(card(page)), await boxOf(ways(page)))).toBe(true)

    await openStartFromTheMenu(page)
    await expect(emptyFavouritesTitle(page)).toBeVisible()
    await expectAReadableCentredCard(page, phoneInLandscape)
  })

  test('a card of the Page d’accueil keeps the width of reading beside a cut-out too', async ({ page }) => {
    await page.setViewportSize(phoneInLandscape)
    await openWithFavourites(page, [])
    await openStartFromTheMenu(page)
    await expect(emptyFavouritesTitle(page)).toBeVisible()
    await setScreenInsets(page, sideInsets)

    expect((await boxOf(card(page))).width).toBeCloseTo(readingWidth, 0)
  })

  test('a nearby card splits under the strip of a map that cannot load', async ({ page }) => {
    await page.route(mapEntryPattern, (route) => route.abort('failed'))
    await page.setViewportSize(phoneInLandscape)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await failNearbyRequestsWithStatus(page, serverFailure)
    await serveMap(page)
    await seedClientStore(page, { ...storeOf([]), mapShown: true })
    await openActivated(page)
    await expect(page.locator('.map-strip')).toBeVisible()
    await expect(ways(page)).toBeVisible()

    expect(isBeside(await boxOf(card(page)), await boxOf(ways(page)))).toBe(true)
  })

  test('at 200 % text in portrait, a card keeps its small sides', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await expect(card(page)).toBeVisible()
    await setTextSize(page, 200)

    expect((await boxOf(card(page))).x).toBe(0.5 * 32)
  })
})

test.describe('006 US6 the columns beside a cut-out, and a map left without room', () => {
  test('the columns of Paramètres and of the search count the width the cut-out leaves', async ({ page }) => {
    const size = { width: 44 * 16 + 60, height: 412 }
    await page.setViewportSize(size)
    await openWithFavourites(page, [])
    await openSettings(page)
    const sectionsAt = () =>
      page
        .locator('.settings-section')
        .evaluateAll((sections) => new Set(sections.map((section) => section.getBoundingClientRect().left)).size)
    expect(await sectionsAt()).toBe(2)

    await setScreenInsets(page, sideInsets)
    expect(await sectionsAt()).toBe(1)

    await page.goBack()
    await headerSearch(page).tap()
    await searchField(page).fill('la')
    const results = page.locator('.search-result')
    await expect(results.nth(1)).toBeVisible()
    const resultsAt = () =>
      results.evaluateAll((all) => new Set(all.map((result) => result.getBoundingClientRect().left)).size)
    expect(await resultsAt()).toBe(1)

    await setScreenInsets(page, { top: 0, right: 0, bottom: 0, left: 0 })
    expect(await resultsAt()).toBe(2)
  })

  test('the hidden map of a tablet never makes a small window scroll', async ({ page }) => {
    await page.setViewportSize(tabletInLandscape)
    await openTheBoardWithTheMap(page, { shown: true })
    await setTextSize(page, 200)
    await page.setViewportSize({ width: 480, height: 400 })
    await waitForFrames(page)
    await expect(mapCanvas(page)).toBeHidden()

    expect(
      await page.evaluate(() => {
        const { scrollWidth, scrollHeight } = document.documentElement

        return { width: scrollWidth, height: scrollHeight }
      }),
    ).toEqual({ width: 480, height: 400 })
  })
})
