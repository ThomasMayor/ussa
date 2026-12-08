import type { Locator } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { rows } from './announcements.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { rowTo } from './row-layout.ts'

function otherStopsToggle(row: Locator, otherStop: string): Locator {
  const name = `${t('board.otherStopsCount', { n: 1 })} ${t('board.otherStops', { stops: otherStop })}`
  return row.getByRole('button', { name, exact: true })
}

test.describe('US3 across stops', () => {
  test('AS-3.1 shows a line served by two nearby stops once, at the stop whose next reachable departure is the earliest', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)

    const bus19 = rowTo(page, '19', 'Vernier-Village')
    await expect(bus19).toHaveCount(1)
    await expect(bus19.locator('.way-out-stop')).toHaveText('Bel-Air')
  })

  test('AS-3.2 reveals the departures of the other stop in one tap, each with its own walk, and hides them in another', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)

    const bus19 = rowTo(page, '19', 'Vernier-Village')
    const toggle = otherStopsToggle(bus19, 'gare Cornavin')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(bus19.locator('time')).toHaveCount(3)

    await toggle.tap()

    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const others = bus19.getByRole('group', { name: t('board.otherStops', { stops: 'gare Cornavin' }) })
    await expect(others).toContainText('gare Cornavin')
    await expect(others.locator('time')).toHaveCount(3)
    await expect(others.locator('.departure-token-too-late')).toHaveCount(1)
    await expect(others.locator('.walk-gate')).toHaveText(t('age.minutes', { n: 4 }))

    await toggle.tap()

    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(others).toHaveCount(0)
  })

  test('AS-3.2 keeps the other stops revealed when the board refreshes, even when the row moves to the other stop', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    const tram18 = rowTo(page, '18', 'Palettes')
    const toggle = otherStopsToggle(tram18, 'gare Cornavin')
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await page.clock.fastForward('01:00')

    await expect.poll(() => requests.length).toBe(2)
    const toggleAfter = otherStopsToggle(tram18, 'Bel-Air')
    await expect(toggleAfter).toHaveAttribute('aria-expanded', 'true')
    await expect(tram18.locator(':scope > .way-out-row > .way-out-main .way-out-stop')).toHaveText('gare Cornavin')
  })

  test('AS-3.3 lists the departures of the Genève station and of the gare Cornavin stop together', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)

    await expect(
      rows(page)
        .filter({ hasText: t('mode.train') })
        .first()
        .locator('.way-out-stop'),
    ).toHaveText('Genève')
    await expect(
      rows(page)
        .filter({ hasText: t('mode.tram') })
        .first(),
    ).toContainText('gare Cornavin')
  })
})
