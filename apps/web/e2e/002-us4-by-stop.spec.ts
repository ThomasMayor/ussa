import { type FavouriteStop, TransportMode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, test } from './api-fixtures.ts'
import { lastHeard, recordHeard, rows, stopGroups, waitForFrames } from './announcements.ts'
import { favouriteToggle } from './favourites.ts'
import { expectTheShippedFace, watchFaces } from './fonts.ts'
import { expectTheByLineView, fullByStopRowsShown, fullRowsShown, openFreshBoardAt } from './row-layout.ts'
import { storedFavouriteStops } from './store.ts'
import { targetsSmallerThanMinimumWhereTheyStand } from './targets.ts'

const minimumFullByStopRows = 9
const minimumFullByLineRows = 10
const sweepStepSeconds = 15
const sweepSteps = 60
const firstGroupStar = '.stop-group:first-child > .stop-group-header > .favourite-toggle'
const belAir: FavouriteStop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  modes: [TransportMode.Bus, TransportMode.Tram],
  removedFromStopList: false,
}

function viewButton(page: Page, label: string): Locator {
  return page.getByRole('group', { name: t('board.view') }).getByRole('button', { name: label, exact: true })
}

function groupHeaders(page: Page): Locator {
  return stopGroups(page).locator('.stop-group-header')
}

function anyStar(scope: Page | Locator): Locator {
  return scope.locator('button.favourite-toggle')
}

async function openTheByStopView(page: Page): Promise<void> {
  await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, 0)
  await viewButton(page, t('board.view.byStop')).tap()
  await expect(groupHeaders(page)).toHaveCount(2)
}

test.describe('002 US4 mark a stop from the "by stop" view (FR-011a)', () => {
  test('AS-4.1: one tap on a "by stop" header star keeps that stop, pressed, heard, the focus and the view staying', async ({
    page,
  }) => {
    await recordHeard(page)
    await openTheByStopView(page)
    const belAirStar = favouriteToggle(groupHeaders(page).first(), 'Bel-Air')
    const cornavinStar = favouriteToggle(groupHeaders(page).nth(1), 'gare Cornavin')
    await expect(belAirStar).toHaveAttribute('aria-pressed', 'false')
    await expect(groupHeaders(page).locator('h2 button')).toHaveCount(0)

    await belAirStar.tap()

    await expect(belAirStar).toHaveAttribute('aria-pressed', 'true')
    await expect(belAirStar).toBeFocused()
    await expect(cornavinStar).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => lastHeard(page)).toBe(announce(t('announce.favouriteAdded', { stop: 'Bel-Air' })))
    expect(await storedFavouriteStops(page)).toEqual([belAir])
    await expect(viewButton(page, t('board.view.byStop'))).toHaveAttribute('aria-pressed', 'true')
  })

  test(`AS-4.2: the "by line" rows carry no star, and ${String(minimumFullByLineRows)} full rows stay shown (001 SC-003)`, async ({
    page,
  }) => {
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, 0)
    await expectTheByLineView(page)

    await expect(rows(page).first()).toBeVisible()
    await expect(anyStar(page)).toHaveCount(0)
    expect(await fullRowsShown(page)).toBeGreaterThanOrEqual(minimumFullByLineRows)
  })

  test(`shows ${String(minimumFullByStopRows)} full "by stop" rows with the stars, with the shipped face, at every 15 s over 15 min`, async ({
    page,
  }) => {
    const faces = watchFaces(page)
    await openTheByStopView(page)
    await expectTheShippedFace(page, faces)
    expect(page.viewportSize()?.height).toBe(839)
    await expect(anyStar(groupHeaders(page))).toHaveCount(2)
    await expect(anyStar(stopGroups(page).locator('li'))).toHaveCount(0)

    const shortClocks: string[] = []
    for (let step = 0; step <= sweepSteps; step += 1) {
      if (step > 0) {
        await page.clock.fastForward(sweepStepSeconds * 1000)
        await waitForFrames(page)
      }

      await expect(page.locator('.status-banner')).toHaveCount(0)
      const shown = await fullByStopRowsShown(page)
      if (shown < minimumFullByStopRows) {
        shortClocks.push(`+${String(step * sweepStepSeconds)} s: ${String(shown)} full rows`)
      }
    }

    expect(shortClocks).toEqual([])
  })

  test('gives the first group star a full 48 × 48 hit area at the top edge of the board, under the fresh-data bar (design rule 2)', async ({
    page,
  }) => {
    await openTheByStopView(page)
    await expect(page.getByTestId('board-scroller')).toHaveJSProperty('scrollTop', 0)
    await expect(page.locator('.fresh-sweep')).toHaveCount(1)
    await expect(page.locator(firstGroupStar)).toHaveCount(1)

    expect(await targetsSmallerThanMinimumWhereTheyStand(page, firstGroupStar)).toEqual([])
  })
})
