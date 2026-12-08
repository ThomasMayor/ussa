import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { numberText } from '../src/i18n/number.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoards, test } from './api-fixtures.ts'

function actions(page: Page): Locator {
  return page.locator('.state-actions')
}

function widenButton(page: Page, radius: number): Locator {
  return actions(page).getByRole('button', {
    name: t('state.action.widen', { radius: numberText(radius) }),
    exact: true,
  })
}

function searchButton(page: Page): Locator {
  return actions(page).getByRole('button', { name: t('search.placeholder'), exact: true })
}

function noStopText(radius: number): string {
  return t('state.noStopNearby.title', { radius: numberText(radius) })
}

function rows(page: Page): Locator {
  return page.getByRole('list', { name: t('board.departures') }).getByRole('listitem')
}

test.describe('US8 wider', () => {
  test('AS-8.1 says there is no stop within 300 m and offers to widen to 600 m in one tap, before the search', async ({
    page,
  }) => {
    await serveNearbyBoards(page, NearbyFixture.NoStopNearby)
    await openActivated(page)

    await expect(page.locator('.state-title')).toHaveText(noStopText(300))
    await expect(widenButton(page, 600)).toBeVisible()
    await expect(widenButton(page, 600)).toHaveClass(/state-action-primary/)
    await expect(searchButton(page)).toBeVisible()
  })

  test('AS-8.2 widens to 600 m, then to 1,000 m, and shows the board of the stops found there', async ({ page }) => {
    const requests = await serveNearbyBoards(page, NearbyFixture.NoStopNearby, [
      { fixture: NearbyFixture.CornavinBelAir, radiusMeters: 1000 },
    ])
    await openActivated(page)

    await widenButton(page, 600).tap()
    await expect(page.locator('.state-title')).toHaveText(noStopText(600))
    await widenButton(page, 1000).tap()

    await expect(rows(page).first()).toBeVisible()
    expect(requests.map(({ radiusMeters }) => radiusMeters)).toEqual([300, 600, 1000])
  })

  test('FR-028 offers only the search when nothing is found within 1,000 m', async ({ page }) => {
    await serveNearbyBoards(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await widenButton(page, 600).tap()
    await widenButton(page, 1000).tap()

    await expect(page.locator('.state-title')).toHaveText(noStopText(1000))
    await expect(actions(page).getByRole('button')).toHaveCount(1)
    await expect(searchButton(page)).toHaveClass(/state-action-primary/)
  })

  test('keeps the widened radius while the rider moves, and starts at 300 m again at the next open (owner decision, Phase 11)', async ({
    page,
    context,
  }) => {
    const requests = await serveNearbyBoards(page, NearbyFixture.NoStopNearby, [
      { fixture: NearbyFixture.CornavinBelAir, radiusMeters: 600 },
    ])
    await openActivated(page)
    await widenButton(page, 600).tap()
    await expect(rows(page).first()).toBeVisible()

    await context.setGeolocation({ latitude: 46.2058, longitude: 6.143, accuracy: 10 })
    await page.clock.fastForward('01:01')
    await expect.poll(() => requests.at(-1)?.latitude).toBe(46.2058)
    expect(requests.at(-1)?.radiusMeters).toBe(600)

    await page.goto('/')
    await expect(page.locator('.state-title')).toHaveText(noStopText(300))
    expect(requests.at(-1)?.radiusMeters).toBe(300)
  })
})
