import { boardRefreshIntervalMilliseconds } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  accessToken,
  expect,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveNearbyBoards,
  test,
} from './api-fixtures.ts'
import { swipe } from './gestures.ts'
import { alsoOnWebkit, alsoOnWebkitTurned } from './webkit-tags.ts'

const belAir = { latitude: 46.2047, longitude: 6.143 }
const nearBelAir = { latitude: 46.2049, longitude: 6.1431 }
const betweenCornavinAndBelAir = { latitude: 46.2072, longitude: 6.1427 }

function departuresList(page: Page): Locator {
  return page.getByRole('list', { name: t('board.departures') })
}

test.describe('US1 glance on open', () => {
  test(
    'AS-1.1 shows the board of the nearby stops with no tap',
    { tag: [alsoOnWebkit, alsoOnWebkitTurned] },
    async ({ page }) => {
      const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)

      const departures = departuresList(page)
      await expect(departures).toBeVisible()
      expect(await departures.getByRole('listitem').count()).toBeGreaterThanOrEqual(10)
      await expect(departures.getByRole('listitem').first()).toContainText('Bel-Air')
      await expect(page.getByText(t('attribution'))).toBeVisible()
      expect(requests).toEqual([
        { ...belAir, radiusMeters: 300, hiddenModes: [], authorization: `Bearer ${accessToken}` },
      ])
    },
  )

  test(
    'AS-1.1 lists the departures of every stop of the board',
    { tag: [alsoOnWebkit, alsoOnWebkitTurned] },
    async ({ page }) => {
      await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
      await openActivated(page)

      const departures = departuresList(page)
      await expect(departures.getByRole('listitem').filter({ hasText: 'gare Cornavin' }).first()).toBeVisible()
      await expect(departures.getByRole('listitem').filter({ hasText: 'Bel-Air' }).first()).toBeVisible()
    },
  )

  test(
    'AS-1.2 updates the board when an accurate fix follows a coarse one',
    { tag: alsoOnWebkit },
    async ({ page, context }) => {
      await context.setGeolocation({ ...belAir, accuracy: 800 })
      const requests = await serveNearbyBoards(page, NearbyFixture.BelAir, [
        { fixture: NearbyFixture.CornavinBelAir, latitude: betweenCornavinAndBelAir.latitude },
      ])
      await openActivated(page)
      await expect(departuresList(page)).toBeVisible()
      await expect(page.getByText(t('board.accuracyPoor', { meters: 800 }))).toBeVisible()

      await context.setGeolocation({ ...betweenCornavinAndBelAir, accuracy: 12 })

      await expect(
        departuresList(page).getByRole('listitem').filter({ hasText: 'gare Cornavin' }).first(),
      ).toBeVisible()
      expect(requests.map(({ latitude, longitude }) => ({ latitude, longitude }))).toEqual([
        belAir,
        betweenCornavinAndBelAir,
      ])
      await expect(page.getByText(t('board.accuracyPoor', { meters: 800 }))).toBeHidden()
    },
  )

  test('AS-1.3 queries again after a move beyond the threshold, at most once per refresh interval', async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ ...belAir, accuracy: 10 })
    const requests = await serveNearbyBoards(page, NearbyFixture.BelAir, [
      { fixture: NearbyFixture.CornavinBelAir, latitude: betweenCornavinAndBelAir.latitude },
    ])
    await openActivated(page)
    await expect(departuresList(page)).toBeVisible()

    await context.setGeolocation({ ...betweenCornavinAndBelAir, accuracy: 10 })
    await page.waitForTimeout(500)
    expect(requests.some((request) => request.latitude === betweenCornavinAndBelAir.latitude)).toBe(false)

    await page.clock.fastForward('01:00')

    await expect
      .poll(() => requests.filter((request) => request.latitude === betweenCornavinAndBelAir.latitude).length)
      .toBe(1)
    await expect(departuresList(page).getByRole('listitem').filter({ hasText: 'gare Cornavin' }).first()).toBeVisible()
  })

  test('AS-1.3 does not query again after a move within the threshold', async ({ page, context }) => {
    await context.setGeolocation({ ...belAir, accuracy: 10 })
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(departuresList(page)).toBeVisible()

    await context.setGeolocation({ ...nearBelAir, accuracy: 10 })
    await page.clock.fastForward('01:00')

    await expect.poll(() => requests.length).toBeGreaterThanOrEqual(2)
    expect(requests.map(({ latitude }) => latitude)).not.toContain(nearBelAir.latitude)
  })

  test('AS-1.4 shows a poor position accuracy', { tag: alsoOnWebkit }, async ({ page, context }) => {
    await context.setGeolocation({ ...belAir, accuracy: 180 })
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(page.getByText(t('board.accuracyPoor', { meters: 180 }))).toBeVisible()
  })

  test('AS-1.4 shows no accuracy notice for a good position', async ({ page, context }) => {
    await context.setGeolocation({ ...belAir, accuracy: 15 })
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(departuresList(page)).toBeVisible()
    await expect(page.getByText(t('board.accuracyPoor', { meters: 15 }))).toHaveCount(0)
  })

  test('FR-021 refreshes the board when the list is pulled down', async ({ page }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    const departures = departuresList(page)
    await expect(departures).toBeVisible()
    const box = await departures.boundingBox()
    if (box === null) {
      throw new Error('The departures list has no box')
    }

    const cdp = await page.context().newCDPSession(page)

    const openedAt = await page.evaluate(() => Date.now())

    await swipe(cdp, box.x + box.width / 2, box.y + 40, box.y + 260)

    await expect.poll(() => requests.length).toBe(2)
    expect(await page.evaluate(() => Date.now())).toBeLessThan(openedAt + boardRefreshIntervalMilliseconds)
  })

  test('FR-021 keeps native scrolling: pulling a scrolled list scrolls it back without refreshing', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    const departures = departuresList(page)
    await expect(departures).toBeVisible()
    const box = await departures.boundingBox()
    if (box === null) {
      throw new Error('The departures list has no box')
    }

    const scroller = page.getByTestId('board-scroller')
    const cdp = await page.context().newCDPSession(page)
    const x = box.x + box.width / 2

    const scrollTop = () => scroller.evaluate((element) => element.scrollTop)
    await swipe(cdp, x, box.y + 500, box.y + 100)
    await expect.poll(scrollTop).toBeGreaterThan(150)
    await expect
      .poll(async () => {
        const before = await scrollTop()
        await page.waitForTimeout(200)
        return (await scrollTop()) === before
      })
      .toBe(true)
    const scrolledTop = await scrollTop()
    await swipe(cdp, x, box.y + 100, box.y + 200)

    await expect.poll(scrollTop).toBeLessThan(scrolledTop)
    await page.waitForTimeout(300)
    expect(requests).toHaveLength(1)
  })
})

test.describe('NotActivated (data-model state transitions, FR-023)', () => {
  test('asks for the activation link without a token, offers the field, the scan and the menu, and asks nothing of the server (002 FR-017, 006 FR-001)', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: t('state.notActivated.title') })).toBeVisible()
    await expect(page.locator('header.board-header.brand-header .brand-name')).toHaveText(t('app.name'))
    expect(
      await page
        .locator('header.board-header.brand-header, h1')
        .evaluateAll((elements) => elements.map((element) => element.tagName.toLowerCase())),
    ).toEqual(['header', 'h1'])
    await expect(page.getByRole('button')).toHaveText([
      '',
      t('activation.confirm'),
      t('activation.help.title'),
      t('activation.scan'),
    ])
    await expect(page.getByRole('button', { name: t('menu.open') })).toBeVisible()
    await expect(page.getByRole('textbox', { name: t('activation.field.label') })).toBeVisible()
    await expect(page.locator('.state-text')).toHaveText(t('state.notActivated.text', { app: t('app.name') }))
    await expect(page).toHaveTitle(t('app.name'))
    await page.waitForTimeout(300)
    expect(requests).toEqual([])
  })

  test('removes the token from the address bar once activated', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(departuresList(page)).toBeVisible()
    expect(page.url()).not.toContain(accessToken)
  })
})
