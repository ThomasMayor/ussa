import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { openStopBoardThroughTheSearch, rows, waitForFrames } from './announcements.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, StopBoardFixture, test } from './api-fixtures.ts'
import { cutTextProblems } from './cut-text.ts'
import { aimAway, chooseAPlace, pill, placeBand, reticle } from './place.ts'
import { holdRow } from './gestures.ts'
import { openTheMenu } from './header.ts'
import { setScreenInsets } from './insets.ts'
import {
  columnsOf,
  phoneInLandscape,
  phoneInPortrait,
  type ScreenSize,
  shownRows,
  tabletInLandscape,
  tabletInPortrait,
  wholeRowsShown,
  wideWindow,
} from './landscape.ts'
import { holdTheTime, largeTextScreens } from './large-text-screens.ts'
import { openTheMeyrinLine } from './line-screen.ts'
import {
  type Box,
  boxOf,
  expectTheEndAboveTheControl,
  expectTheMapDrawn,
  mapCanvas,
  mapControl,
  mapEntryPattern,
  mapPanel,
  mapTestTimeoutMilliseconds,
  openTheBoardWithTheMap,
  overlap,
  riderDot,
  showTheMap,
} from './map.ts'
import { targetsSmallerThanMinimum } from './targets.ts'
import { setTextSize } from './text-size.ts'
import { alsoOnWebkitTurned } from './webkit-tags.ts'

const readingWidth = 32 * 16
const departuresWidth = 25 * 16
const turnedScreens = [
  { name: 'the phone in landscape', size: phoneInLandscape, percents: [85, 100, 130, 200] },
  { name: 'a tablet', size: tabletInLandscape, percents: [100, 200] },
]

async function openAt(page: Page, size: ScreenSize, shown: boolean): Promise<void> {
  await page.setViewportSize(size)
  await openTheBoardWithTheMap(page, { shown })
}

function rightOf({ x, width }: Box): number {
  return x + width
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US6 every screen in landscape and on a tablet (FR-034a, SC-010)', () => {
  for (const { name, open } of largeTextScreens) {
    test(`${name}: nothing cut, sideways or too small to touch`, async ({ page }) => {
      await open(page)
      await holdTheTime(page)
      const found = []

      for (const { name: turned, size, percents } of turnedScreens) {
        await page.setViewportSize(size)
        for (const percent of percents) {
          await setTextSize(page, percent)
          await waitForFrames(page)
          found.push({
            turned,
            percent,
            cutText: await cutTextProblems(page),
            smallTargets: await targetsSmallerThanMinimum(page),
            sideways: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
          })
        }
      }

      expect(found).toEqual(
        turnedScreens.flatMap(({ name: turned, percents }) =>
          percents.map((percent) => ({ turned, percent, cutText: [], smallTargets: [], sideways: false })),
        ),
      )
    })
  }
})

test.describe('006 US6 the board beside its map (AS-6.1, AS-6.2, AS-6.6, SC-010, design evaluation rules 11 to 17)', () => {
  test(
    'on the phone in landscape the map stands on the left over the whole height, with three departures at least beside it',
    { tag: alsoOnWebkitTurned },
    async ({ page }, testInfo) => {
      const size = testInfo.project.name.startsWith('webkit') ? page.viewportSize() : phoneInLandscape
      await openAt(page, size ?? phoneInLandscape, true)
      const { width, height } = size ?? phoneInLandscape
      const map = await boxOf(mapPanel(page))
      const header = await boxOf(page.locator('.board-header'))

      expect(map).toMatchObject({ x: 0, y: 0, height })
      expect(map.width).toBeCloseTo(Math.min(width / 2, width - departuresWidth), 0)
      expect(header).toMatchObject({ x: map.width, y: 0 })
      expect(rightOf(header)).toBeCloseTo(width, 0)
      expect(await wholeRowsShown(page)).toBeGreaterThanOrEqual(3)
      await expect(riderDot(page)).toBeVisible()
    },
  )

  for (const { name, size, shown, columns, pane } of [
    { name: 'the phone in landscape without the map', size: phoneInLandscape, shown: false, columns: 2, pane: 0 },
    { name: 'a tablet in portrait', size: tabletInPortrait, shown: true, columns: 1, pane: 368 },
    { name: 'a tablet in landscape', size: tabletInLandscape, shown: true, columns: 1, pane: 512 },
    { name: 'a tablet without the map', size: tabletInLandscape, shown: false, columns: 2, pane: 0 },
    { name: 'a wide window', size: wideWindow, shown: true, columns: 2, pane: 576 },
    { name: 'a wide window without the map', size: wideWindow, shown: false, columns: 3, pane: 0 },
  ]) {
    test(`${name}: ${String(columns)} column(s), over the whole width, each within the width of reading`, async ({
      page,
    }) => {
      await openAt(page, size, shown)
      const shownNow = await shownRows(page)

      expect(columnsOf(shownNow)).toBe(columns)
      expect(Math.min(...shownNow.map(({ left }) => left))).toBeCloseTo(pane, 0)
      expect(Math.max(...shownNow.map(({ right }) => right))).toBeCloseTo(size.width, 0)
      expect(Math.max(...shownNow.map(({ left, right }) => right - left))).toBeLessThanOrEqual(readingWidth)
    })
  }

  test('the order of the list is read across, then down', async ({ page }) => {
    await openAt(page, phoneInLandscape, false)
    const [first, second, third] = await shownRows(page)

    expect(second?.top).toBe(first?.top)
    expect(second?.left).toBeGreaterThan(first?.left ?? 0)
    expect(third?.left).toBe(first?.left)
    expect(third?.top).toBeGreaterThan(first?.top ?? 0)
  })

  test('a stop keeps its departures in one column in « par arrêt »', async ({ page }) => {
    await openAt(page, phoneInLandscape, false)
    await page.getByRole('button', { name: t('board.view.byStop'), exact: true }).tap()
    const groups = page.locator('.stop-group')
    await expect(groups.first()).toBeVisible()
    const [first, second] = [await boxOf(groups.nth(0)), await boxOf(groups.nth(1))]

    expect(second.y).toBe(first.y)
    expect(second.x).toBeCloseTo(rightOf(first), 0)
    expect(
      await groups
        .first()
        .locator('.way-out')
        .evaluateAll((all) => new Set(all.map((row) => row.getBoundingClientRect().left)).size),
    ).toBe(1)
  })

  for (const { name, open } of [
    { name: "a line's board", open: openTheMeyrinLine },
    {
      name: "a stop's board",
      open: async (page: Page) => {
        await page.context().clearPermissions()
        await openStopBoardThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin')
      },
    },
    {
      name: "a chosen place's board, its map hidden",
      open: async (page: Page) => {
        await openTheBoardWithTheMap(page, { shown: true })
        await chooseAPlace(page)
        await expect(placeBand(page)).toBeVisible()
        await mapControl(page).tap()
        await expect(mapPanel(page)).toHaveCount(0)
      },
    },
  ]) {
    test(`${name} uses the width too`, async ({ page }) => {
      await open(page)
      await page.setViewportSize(phoneInLandscape)
      await waitForFrames(page)
      const shownNow = await shownRows(page)

      expect(columnsOf(shownNow)).toBe(2)
      expect(Math.max(...shownNow.map(({ right }) => right))).toBeCloseTo(phoneInLandscape.width, 0)
    })
  }

  test('at 200 % text the departures win: no map, one column, two rows at least in reach', async ({ page }) => {
    await openAt(page, phoneInLandscape, true)
    await setTextSize(page, 200)

    await expect(mapCanvas(page)).toBeHidden()
    const shownNow = await shownRows(page)
    expect(columnsOf(shownNow)).toBe(1)
    expect(shownNow.length).toBeGreaterThanOrEqual(2)
    await expectTheEndAboveTheControl(page, page.getByTestId('board-scroller'))
  })

  test('the controls of the map stay in its pane, apart from each other, and the list ends clear of the map control', async ({
    page,
  }) => {
    await openAt(page, phoneInLandscape, true)
    await aimAway(page, 70, 30)
    const map = await boxOf(mapPanel(page))
    const parts = [
      await boxOf(pill(page)),
      await boxOf(reticle(page)),
      await boxOf(page.locator('.map-return')),
      await boxOf(page.locator('.map-attribution')),
    ]

    for (const [at, part] of parts.entries()) {
      expect(part.x).toBeGreaterThanOrEqual(map.x)
      expect(rightOf(part)).toBeLessThanOrEqual(rightOf(map))
      expect(parts.slice(at + 1).some((other) => overlap(part, other))).toBe(false)
    }

    expect((await boxOf(mapControl(page))).x).toBeGreaterThan(rightOf(map))
    await expectTheEndAboveTheControl(page, page.getByTestId('board-scroller'))
  })

  test('a cut-out on the left: the drawing runs under it, the controls and the marker stay inside', async ({
    page,
  }) => {
    const insets = { top: 0, right: 47, bottom: 21, left: 47 }
    await page.setViewportSize(phoneInLandscape)
    await setScreenInsets(page, insets)
    await openTheBoardWithTheMap(page, { shown: true })
    const map = await boxOf(mapPanel(page))
    const credit = await boxOf(page.locator('.map-attribution'))
    const dot = await boxOf(riderDot(page))

    expect(map).toMatchObject({ x: 0, height: phoneInLandscape.height })
    expect(credit.x).toBeGreaterThanOrEqual(insets.left)
    expect(credit.y + credit.height).toBeLessThanOrEqual(phoneInLandscape.height - insets.bottom)
    expect(dot.x + dot.width / 2).toBeCloseTo((insets.left + map.width) / 2, 0)
    const shownNow = await shownRows(page)
    expect(Math.min(...shownNow.map(({ left }) => left))).toBeCloseTo(map.width, 0)
    expect(Math.max(...shownNow.map(({ right }) => right))).toBeCloseTo(phoneInLandscape.width - insets.right, 0)
  })

  test('a bar at the top: the map runs under it, the header and the departures start below', async ({ page }) => {
    const top = 24
    await page.setViewportSize(phoneInLandscape)
    await setScreenInsets(page, { top, right: 0, bottom: 0, left: 0 })
    await openTheBoardWithTheMap(page, { shown: true })

    expect(await boxOf(mapPanel(page))).toMatchObject({ x: 0, y: 0, height: phoneInLandscape.height })
    expect((await boxOf(page.locator('.board-header'))).y).toBe(top)
  })

  test('a map that cannot load says so over the width, and leaves the rows their columns', async ({ page }) => {
    await page.route(mapEntryPattern, (route) => route.abort('failed'))
    await page.setViewportSize(phoneInLandscape)
    await openTheBoardWithTheMap(page, { shown: true, awaitsTheDrawing: false })
    const strip = page.locator('.map-strip')
    await expect(strip).toContainText(t('map.unavailable'))

    expect((await boxOf(strip)).width).toBeCloseTo(phoneInLandscape.width, 0)
    expect(columnsOf(await shownRows(page))).toBe(2)
  })

  test('the menu opens over the departures, and the map beside it stays whole', async ({ page }) => {
    await openAt(page, phoneInLandscape, true)
    await openTheMenu(page)
    const menu = await boxOf(page.locator('.app-menu'))
    const map = await boxOf(mapPanel(page))

    expect(menu.x).toBeCloseTo(rightOf(map), 0)
    expect(rightOf(menu)).toBeCloseTo(phoneInLandscape.width, 0)
    await expect(mapPanel(page)).toHaveAttribute('inert', '')
  })

  test('a row swiped in one column never covers the row beside it', async ({ page }) => {
    await openAt(page, phoneInLandscape, false)
    const held = await holdRow(page, rows(page).nth(1), -120)
    await held.moveBy(-120)
    const covered = await rows(page)
      .first()
      .evaluate((row) => {
        const { right, top, height } = row.getBoundingClientRect()

        return document.elementFromPoint(right - 40, top + height / 2)?.closest('.way-out') === row
      })
    await held.lift()

    expect(covered).toBe(true)
  })

  test('the pane is uncovered from the left in 180 ms, its width never animated, and at once with less motion', async ({
    page,
  }) => {
    await openAt(page, phoneInLandscape, false)
    const motionOf = () =>
      mapPanel(page).evaluate((panel) => {
        const { animationName, animationDuration } = getComputedStyle(panel)

        return { animationName, animationDuration, width: panel.getBoundingClientRect().width }
      })
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
    await mapControl(page).tap()
    await page.clock.runFor(90)
    expect(await motionOf()).toEqual({
      animationName: 'map-pane-in',
      animationDuration: '0.18s',
      width: phoneInLandscape.width / 2,
    })

    await page.clock.resume()
    await expectTheMapDrawn(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.fastForward(1000)
    await mapControl(page).tap()
    await expect(mapPanel(page)).toHaveCount(0)
    await page.clock.fastForward(1000)
    await showTheMap(page)
    expect((await motionOf()).animationName).toBe('none')
  })
})

test.describe('006 US6 the cards and the texts on a wide screen (FR-034a, design handoff 2, general rules 1 to 3)', () => {
  test('a card with actions splits in two on the phone in landscape, and stays one column on a high window', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await expect(page.locator('.state-actions')).toBeVisible()
    await page.setViewportSize(phoneInLandscape)
    const card = await boxOf(page.locator('.state-card'))
    const actions = await boxOf(page.locator('.state-actions'))
    expect(actions.x).toBeGreaterThan(rightOf(card))
    expect(actions.y).toBeCloseTo(card.y, 0)

    await page.setViewportSize(wideWindow)
    const centred = await boxOf(page.locator('.state-card'))
    expect(centred.width).toBeLessThanOrEqual(readingWidth)
    expect(centred.x).toBeCloseTo(wideWindow.width - rightOf(centred), 0)
    expect((await boxOf(page.locator('.state-actions'))).x).toBe(centred.x)
  })

  test('back in portrait, the board has the layout it had', async ({ page }) => {
    await openAt(page, phoneInPortrait, true)
    const map = await boxOf(mapPanel(page))
    const before = await shownRows(page)
    await page.setViewportSize(phoneInLandscape)
    await expect.poll(async () => (await boxOf(mapPanel(page))).height).toBe(phoneInLandscape.height)

    await page.setViewportSize(phoneInPortrait)
    await expect.poll(() => boxOf(mapPanel(page))).toEqual(map)
    expect(await shownRows(page)).toEqual(before)
  })
})
