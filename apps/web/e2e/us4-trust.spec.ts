import { staleAfterMilliseconds } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import { rows } from './announcements.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  failNearbyRequestsWithStatus,
  fixtureGeneratedAt,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  test,
} from './api-fixtures.ts'
import { departureCells, rowTo } from './row-layout.ts'

function dataAge(page: Page): Locator {
  return page.locator('.data-age')
}

function banner(page: Page): Locator {
  return page.locator('.status-banner')
}

test.describe('US4 trust', () => {
  test('AS-4.1 marks a real-time time and shows its deviation with its sign', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    const tram12 = departureCells(rowTo(page, '12', 'Lancy-Bachet-Gare'))
    await expect(tram12.locator('time')).toHaveText(['1′', '7′', '9′'])
    await expect(tram12.locator('.departure-token-deviation')).toHaveText(['+2', '−1', '+6'])
    await expect(tram12.first().locator('.live-mark')).toHaveCount(1)
    await expect(tram12.first().locator('.visually-hidden')).toHaveText(
      `${t('time.inMinute')}, ${t('departure.realTime')}, ${t('departure.minutesLate', { n: 2 })}, ${t('departure.next')}`,
    )
    await expect(tram12.nth(1).locator('.visually-hidden')).toHaveText(
      `${t('time.inMinutes', { n: 7 })}, ${t('departure.realTime')}, ${t('departure.minuteEarly')}`,
    )
  })

  test('AS-4.2 marks a timetabled time, in minutes and as a clock time beyond 30 minutes', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.AnnemasseDeffaugt)
    await openActivated(page)

    const t2 = departureCells(rowTo(page, 'T2', 'Gaillard, Fossard'))
    await expect(t2.locator('time')).toHaveText(['2′', '17′', '08:48'])
    await expect(t2.locator('.live-mark')).toHaveCount(0)
    await expect(t2.locator('.departure-token-deviation')).toHaveCount(0)
    await expect(t2.nth(2).locator('.visually-hidden')).toHaveText(
      `${t('time.atClock', { time: '08:48' })}, ${t('departure.timetabled')}`,
    )
  })

  test('AS-4.3 strikes a cancelled departure and never counts it as the next one', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    const bernex = departureCells(rowTo(page, '14', 'Bernex-Vailly'))
    const cancelled = bernex.nth(1)
    await expect(cancelled.locator('time')).toHaveText('8′')
    await expect(cancelled.locator('time')).toHaveCSS('text-decoration-line', 'line-through')
    await expect(cancelled.locator('.live-mark')).toHaveCount(0)
    await expect(cancelled).toContainText(t('departure.cancelled'))
    await expect(cancelled.locator('.visually-hidden')).toContainText(t('departure.cancelled'))

    const order = await rows(page).evaluateAll((items) =>
      items.map(
        (item) =>
          `${item.querySelector('.line-code')?.textContent ?? ''} ${item.querySelector('.way-out-destination')?.textContent ?? ''}`,
      ),
    )
    expect(order.indexOf('12 Moillesulaz')).toBeGreaterThan(order.indexOf('17 Annemasse, Perrier-Aubrac'))
    await expect(departureCells(rowTo(page, '12', 'Moillesulaz')).first()).toContainText(t('departure.cancelled'))
  })

  test('AS-4.4 shows the freshness at all times, live with no running age up to 2 min, and marks the board stale beyond 2 min', async ({
    page,
  }) => {
    const live = t('board.refresh', { status: t('board.live') })
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(dataAge(page)).toHaveText(t('board.live'))
    await expect(dataAge(page)).toHaveAccessibleName(live)
    await expect(banner(page)).toHaveCount(0)

    await page.clock.fastForward('00:45')
    await expect(dataAge(page)).toHaveText(t('board.live'))
    await expect(dataAge(page)).toHaveAccessibleName(live)
    await expect(banner(page)).toHaveCount(0)

    await page.clock.pauseAt((await fixtureGeneratedAt(NearbyFixture.BelAir)) + staleAfterMilliseconds)
    await expect(dataAge(page)).toHaveText(t('board.live'))
    await expect(dataAge(page)).toHaveAccessibleName(live)
    await expect(banner(page)).toHaveCount(0)

    await page.clock.resume()
    await expect(dataAge(page)).toHaveText(
      `${t('board.staleShort')} ${t('board.ago', { age: t('age.minutes', { n: 2 }) })}`,
    )
    await expect(dataAge(page)).toHaveAccessibleName(
      t('board.refresh', { status: t('board.staleAgo', { age: t('age.minutes', { n: 2 }) }) }),
    )
    await expect(banner(page)).toHaveText(t('board.banner.stale'))
    await expect(page.getByRole('status').filter({ hasText: announce(t('board.banner.stale')) })).toHaveCount(1)
  })

  test('AS-4.5 marks the departure that just left, and not as a next one', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    const meyrin = rowTo(page, '14', 'Meyrin-Gravière')
    await expect(meyrin.locator('.departed-mark .visually-hidden')).toHaveText(t('time.departedAgo', { n: 3 }))
    await expect(departureCells(meyrin).locator('time')).toHaveText([t('time.nowShort'), '4′', '11′'])
    const departedAt = '2026-11-19T06:28:48.000Z'
    await expect(meyrin.locator(`.departed-mark`)).toHaveCount(1)
    await expect(departureCells(meyrin).locator(`time[datetime="${departedAt}"]`)).toHaveCount(0)
    const fixtureTime = Date.parse('2026-11-19T06:31:56.857Z')
    for (const datetime of await departureCells(meyrin)
      .locator('time')
      .evaluateAll((times) => times.map((time) => time.getAttribute('datetime')))) {
      expect(Date.parse(datetime ?? '')).toBeGreaterThan(fixtureTime)
    }
  })

  test('AS-4.6 gives every time its meaning in words, and hides the bare symbols from screen readers', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    const all = page.locator('.departure-token')
    const labels = await all.locator('.visually-hidden').allTextContents()
    expect(labels.length).toBe(await all.count())
    for (const label of labels) {
      expect(label.includes(t('departure.realTime')) || label.includes(t('departure.timetabled'))).toBe(true)
    }

    await expect(all.locator('.departure-token-time[aria-hidden="true"]')).toHaveCount(await all.count())
    await expect(page.getByText(t('departure.minutesLate', { n: 2 })).first()).toBeAttached()
  })

  test('FR-024 opens offline on the last board, marked with its age', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rowTo(page, '12', 'Lancy-Bachet-Gare').locator('.way-out-meta')).toContainText(
      t('board.walkingDistance', { meters: 10 }),
    )

    await failNearbyRequestsWithNetworkError(page)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    })
    await page.clock.fastForward('02:01')
    await page.reload()

    await expect(banner(page)).toHaveText(t('board.banner.offline', { age: t('age.minutes', { n: 2 }) }))
    await expect(rowTo(page, '12', 'Lancy-Bachet-Gare')).toHaveCount(1)
    await expect(dataAge(page)).toHaveText(
      `${t('board.staleShort')} ${t('board.ago', { age: t('age.minutes', { n: 2 }) })}`,
    )
    await expect(rowTo(page, '12', 'Lancy-Bachet-Gare').locator('.way-out-meta')).not.toContainText(
      t('board.walkingDistance', { meters: 10 }),
    )
  })

  test('FR-023 says the timetable source is down and keeps the last board, with its age beyond 2 min', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rowTo(page, '12', 'Lancy-Bachet-Gare')).toHaveCount(1)

    await failNearbyRequestsWithStatus(page, {
      status: 503,
      body: { error: { code: 'ProviderUnavailable', message: 'The provider does not answer' } },
    })
    await page.clock.fastForward('01:00')

    await expect(banner(page)).toHaveText(t('board.banner.providerDownRecent'))
    await expect(rowTo(page, '12', 'Lancy-Bachet-Gare')).toHaveCount(1)

    await page.clock.fastForward('01:01')
    await expect(banner(page)).toHaveText(t('board.banner.providerDown', { age: t('age.minutes', { n: 2 }) }))
    await expect(rowTo(page, '12', 'Lancy-Bachet-Gare')).toHaveCount(1)
  })

  test('FR-023 says when the data budget is available again, without a last board', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await failNearbyRequestsWithStatus(page, {
      status: 429,
      body: { error: { code: 'QuotaReached', message: 'Quota reached', retryAfterSeconds: 900 } },
    })
    await openActivated(page)

    await expect(page.locator('.state-text')).toHaveText(t('state.quota.text', { time: '07:46' }))
    await expect(page.getByRole('status')).toHaveText(announce(t('state.quota.title')))
    await expect(rows(page)).toHaveCount(0)
  })
})
