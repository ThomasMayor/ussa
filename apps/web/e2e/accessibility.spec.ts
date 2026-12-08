import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import { z } from 'zod'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  failNearbyRequestsWithStatus,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import { cardTitle, searchResults } from './announcements.ts'
import { expectNoViolations } from './axe.ts'
import { backFromSettings, menuControl, openSettings } from './header.ts'
import { largeTextScreens006 } from './large-text-screens-006.ts'
import { goneStopHistoryEntry, pushHistoryEntry } from './history.ts'

function rows(page: Page): Locator {
  return page.getByRole('list', { name: t('board.departures') }).getByRole('listitem')
}

function fixturePath(fixture: NearbyFixture | StopBoardFixture): string {
  return join(import.meta.dirname, 'fixtures', `${fixture}.json`)
}

async function serveBoardWithoutDepartures(page: Page): Promise<void> {
  const fixture = z.looseObject({}).parse(JSON.parse(await readFile(fixturePath(NearbyFixture.BelAir), 'utf8')))
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', (route) => route.fulfill({ json: { ...fixture, departures: [] } }))
}

const providerDown = { error: { code: 'ProviderUnavailable', message: 'The provider does not answer' } }

test.describe('Accessibility of every screen (T102, FR-033, constitution IX)', () => {
  test('the Live board, by line with trains hidden in Paramètres (002: the filter panel left the board), then by stop', async ({
    page,
  }) => {
    test.slow()
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await page
      .getByRole('group', { name: t('modes.filter') })
      .getByRole('button', { name: t('mode.train') })
      .tap()
    await backFromSettings(page)
    await expect(page.locator('.board-notice')).toHaveText(t('board.modesHidden', { modes: t('mode.many.train') }))
    await expectNoViolations(page)
    await page
      .getByRole('group', { name: t('board.view') })
      .getByRole('button', { name: t('board.view.byStop') })
      .tap()
    await expect(page.getByRole('region').first()).toBeVisible()
    await expectNoViolations(page)
  })

  test('a row with its other stops revealed', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await page
      .getByRole('button', { name: new RegExp(t('board.otherStops', { stops: '' })) })
      .first()
      .tap()
    await expect(
      page.getByRole('group', { name: new RegExp(t('board.otherStops', { stops: '' })) }).first(),
    ).toBeVisible()
    await expectNoViolations(page)
  })

  test('the Stale board, then Offline, then the provider down, over the last board', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await page.clock.fastForward('02:01')
    await expect(page.locator('.status-banner')).toHaveText(t('board.banner.stale'))
    await expectNoViolations(page)

    await failNearbyRequestsWithNetworkError(page)
    await page.clock.fastForward('01:00')
    await expect(page.locator('.status-banner')).toBeVisible()
    await expect(page.locator('.status-banner')).not.toHaveText(t('board.banner.stale'))
    await expectNoViolations(page)

    await failNearbyRequestsWithStatus(page, { status: 503, body: providerDown })
    await page.clock.fastForward('01:00')
    await expect(page.locator('.status-banner')).toContainText(t('board.banner.providerDown', { age: '' }).trim())
    await expectNoViolations(page)
  })

  test('the quota reached and our server failing, without a board', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await failNearbyRequestsWithStatus(page, {
      status: 429,
      body: { error: { code: 'QuotaReached', message: 'Quota reached', retryAfterSeconds: 900 } },
    })
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.quota.title'))
    await expect(page.locator('.state-text')).toHaveText(t('state.quota.text', { time: '07:46' }))
    await expectNoViolations(page)

    await failNearbyRequestsWithStatus(page, {
      status: 503,
      body: { error: { code: 'StopIndexUnavailable', message: 'Loading' } },
    })
    await page.reload()
    await expect(cardTitle(page)).toHaveText(t('state.stopIndexLoading.title'))
    await expectNoViolations(page)
  })

  test('follows the system theme (FR-033)', async ({ page }, testInfo) => {
    await page.goto('/')
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(background).toBe(testInfo.project.use.colorScheme === 'dark' ? 'rgb(5, 22, 29)' : 'rgb(251, 246, 236)')
  })

  test('the loading screen, then the quiet banner over the kept board', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await page.unroute('**/v1/nearby')
    await page.route('**/v1/nearby', () => undefined)
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.loading.title'))
    await expectNoViolations(page)

    await page.unroute('**/v1/nearby')
    await page.route('**/v1/nearby', (route) => route.fulfill({ path: fixturePath(NearbyFixture.BelAir) }))
    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    await page.unroute('**/v1/nearby')
    await page.route('**/v1/nearby', () => undefined)
    await page.reload()
    await expect(page.locator('.status-banner-quiet')).toHaveText(t('board.banner.loading'))
    await expect(rows(page).first()).toBeVisible()
    await expectNoViolations(page)
  })

  test('offline and the provider down, without a board, then the quota banner over a board', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await failNearbyRequestsWithNetworkError(page)
    await openActivated(page)
    await expect(cardTitle(page)).toBeVisible()
    await expectNoViolations(page)

    await failNearbyRequestsWithStatus(page, { status: 503, body: providerDown })
    await page.reload()
    await expect(cardTitle(page)).toHaveText(t('state.providerDown.title'))
    await expectNoViolations(page)

    await page.unroute('**/v1/nearby')
    await page.route('**/v1/nearby', (route) => route.fulfill({ path: fixturePath(NearbyFixture.BelAir) }))
    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    await failNearbyRequestsWithStatus(page, {
      status: 429,
      body: { error: { code: 'QuotaReached', message: 'Quota reached', retryAfterSeconds: 900 } },
    })
    await page.clock.fastForward('01:00')
    await expect(page.locator('.status-banner')).toContainText(t('board.banner.quota', { time: '' }).trim())
    await expectNoViolations(page)
  })

  test('the activation screen', async ({ page }) => {
    await page.goto('/')
    await expect(cardTitle(page)).toHaveText(t('state.notActivated.title'))
    await expectNoViolations(page)
  })

  for (const { name, open } of largeTextScreens006) {
    test(`006: ${name}`, async ({ page }) => {
      await open(page)
      await expectNoViolations(page)
    })
  }

  test('no stop nearby, with the widen and search actions', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.noStopNearby.title', { radius: '300' }))
    await expectNoViolations(page)
  })

  test('EmptyBoard says there is no departure in the hour around the rider, with the board header', async ({
    page,
  }) => {
    await serveBoardWithoutDepartures(page)
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.emptyBoard.title'))
    await expect(page.locator('.board-header .data-age')).toBeVisible()
    await expect(rows(page)).toHaveCount(0)
    await expectNoViolations(page)
  })
})

test.describe('Accessibility without a position (T102)', () => {
  test.use({ permissions: [] })

  test('the search, its results and no result, then a stop board and a stop gone from the index', async ({ page }) => {
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)
    await page.getByRole('button', { name: t('search.placeholder'), exact: true }).tap()
    await expect(page.getByRole('searchbox', { name: t('search.placeholder') })).toBeFocused()
    await expectNoViolations(page)
    await page.getByRole('searchbox', { name: t('search.placeholder') }).fill('plainp')
    await expect(searchResults(page).first()).toBeVisible()
    await expectNoViolations(page)

    await page.getByRole('searchbox', { name: t('search.placeholder') }).fill('zzqx')
    await expect(page.locator('.search-screen .state-title')).toHaveText(t('search.noResult.title'))
    await expect(page.locator('.search-screen .state-text')).toHaveText(t('search.noResult.text'))
    await expectNoViolations(page)

    await page.getByRole('searchbox', { name: t('search.placeholder') }).fill('plainp')
    await searchResults(page).first().tap()
    await expect(rows(page).first()).toBeVisible()
    await expectNoViolations(page)

    const stopBoard = z
      .looseObject({})
      .parse(JSON.parse(await readFile(fixturePath(StopBoardFixture.Plainpalais), 'utf8')))
    await page.route(
      (url) => url.pathname === `/v1/stops/${encodeURIComponent('ch:1:sloid:87907')}/departures`,
      (route) => route.fulfill({ json: { ...stopBoard, departures: [] } }),
    )
    await page.clock.fastForward('01:00')
    await expect(cardTitle(page)).toHaveText(t('state.emptyStopBoard.title'))
    await expectNoViolations(page)

    await pushHistoryEntry(page, goneStopHistoryEntry)
    await page.reload()
    await expect(cardTitle(page)).toHaveText(t('state.stopNotFound.title'))
    await expectNoViolations(page)
  })

  test('location denied, with the search', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.locationDenied.title'))
    await expectNoViolations(page)
  })
})

test.describe('Accessibility with no position fix (T102)', () => {
  test('no position fix, with the search and "Réessayer"', async ({ page, context }) => {
    await context.setGeolocation(null)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.noFix.title'))
    await expectNoViolations(page)
  })
})

test.describe('Text at 200 % (T102, constitution IX)', () => {
  test('the board stays usable: no sideways scroll, the header actions and the first rows in view', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await page.addStyleTag({ content: 'html { font-size: 200%; }' })

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    for (const action of [
      page.locator('.board-header .data-age'),
      page.getByRole('button', { name: t('search.placeholder'), exact: true }),
      page.getByRole('group', { name: t('board.view') }),
      menuControl(page),
    ]) {
      await expect(action).toBeInViewport()
    }

    await expect(rows(page).first()).toBeInViewport()
    await expect(rows(page).first().locator('.line-code')).toBeVisible()
    await expect(rows(page).first().locator('.departure-token').first()).toBeInViewport()
    await expectNoViolations(page)
  })
})

test.describe('Requests stay on the app origin (T102, constitution III)', () => {
  test('a whole session asks nothing of a third party', async ({ page }) => {
    const origins = new Set<string>()
    page.on('request', (request) => {
      if (!request.url().startsWith('data:')) {
        origins.add(new URL(request.url()).origin)
      }
    })
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: false })
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await page.getByRole('button', { name: t('search.placeholder'), exact: true }).tap()
    await page.getByRole('searchbox', { name: t('search.placeholder') }).fill('cornavin')
    await searchResults(page).first().tap()
    await expect(rows(page).first()).toBeVisible()
    await page.goBack()
    await page.goBack()
    await expect(rows(page).first()).toBeVisible()

    expect([...origins]).toEqual([new URL(page.url()).origin])
  })
})
