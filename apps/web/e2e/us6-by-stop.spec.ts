import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { alsoOnWebkit } from './webkit-tags.ts'

function viewButton(page: Page, label: string): Locator {
  return page.getByRole('group', { name: t('board.view') }).getByRole('button', { name: label, exact: true })
}

function stopSection(page: Page, stopName: string): Locator {
  return page.getByRole('region', { name: new RegExp(`^${stopName}\\b`) })
}

function rowsIn(section: Locator): Locator {
  return section.getByRole('listitem')
}

test.describe('US6 by stop', () => {
  test(
    'AS-6.1 regroups the departures under their stops, nearest first, one row per line and direction',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
      await openActivated(page)
      await expect(page.getByRole('list', { name: t('board.departures') })).toBeVisible()
      await expect(viewButton(page, t('board.view.byLine'))).toHaveAttribute('aria-pressed', 'true')

      await viewButton(page, t('board.view.byStop')).tap()

      await expect(viewButton(page, t('board.view.byStop'))).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('list', { name: t('board.departures') })).toHaveCount(0)
      await expect(page.locator('.stop-group-name')).toHaveText(['Bel-Air', 'gare Cornavin'])
      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2)
      for (const stop of ['Bel-Air', 'gare Cornavin']) {
        const bus19 = rowsIn(stopSection(page, stop)).filter({
          has: page.locator('.line-code', { hasText: /^19$/ }),
        })
        await expect(bus19.filter({ hasText: 'Vernier-Village' })).toHaveCount(1)
      }

      await expect(page.getByRole('button', { name: new RegExp(t('board.otherStops', { stops: '' })) })).toHaveCount(0)
    },
  )

  test('AS-6.2 returns to the line view in one more tap', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    const firstRow = page
      .getByRole('list', { name: t('board.departures') })
      .getByRole('listitem')
      .first()
    await expect(firstRow).toBeVisible()
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
    const firstLine = await firstRow.locator('.line-code').textContent()
    const firstDestination = await firstRow.locator('.way-out-destination').textContent()

    await viewButton(page, t('board.view.byStop')).tap()
    await expect(stopSection(page, 'Bel-Air')).toBeVisible()
    await viewButton(page, t('board.view.byLine')).tap()

    await expect(viewButton(page, t('board.view.byLine'))).toHaveAttribute('aria-pressed', 'true')
    await expect(firstRow.locator('.line-code')).toHaveText(firstLine ?? '')
    await expect(firstRow.locator('.way-out-destination')).toHaveText(firstDestination ?? '')
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0)
  })

  test('opens the stop view at its top, with the nearest stop first, after scrolling the line view', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(page.getByRole('list', { name: t('board.departures') })).toBeVisible()
    await page.getByTestId('board-scroller').evaluate((scroller) => {
      scroller.scrollTop = scroller.scrollHeight
    })

    await viewButton(page, t('board.view.byStop')).tap()

    await expect(page.locator('.stop-group-header').first()).toBeInViewport()
  })

  test('explains, in the by-stop view, a nearby stop with no departure left in the hour (spec edge case)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(page.getByRole('list', { name: t('board.departures') })).toBeVisible()

    await page.clock.fastForward('29:00')
    await viewButton(page, t('board.view.byStop')).tap()

    const cornavin = stopSection(page, 'gare Cornavin')
    await expect(cornavin).toContainText(t('board.stopEmpty'))
    await expect(rowsIn(cornavin)).toHaveCount(0)
    await expect(rowsIn(stopSection(page, 'Genève')).first()).toBeVisible()
  })
})
