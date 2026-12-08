import { accessToken, expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { openSettings } from './header.ts'
import { partsInTheInsets, type ScreenInsets, ScrolledTo, setScreenInsets, spaceAfterTheScrolledEnd } from './insets.ts'
import { holdTheTime, largeTextScreens } from './large-text-screens.ts'
import {
  boxOf,
  expectTheEndAboveTheControl,
  expectTheMapDrawn,
  mapCanvas,
  mapControl,
  mapPanel,
  openTheBoardWithTheMap,
  scrollRoundingPixels,
} from './map.ts'
import { serveMap } from './map-fixtures.ts'
import { storeOf } from './start.ts'
import { seedClientStore } from './store.ts'
import { setTextSize } from './text-size.ts'

const portrait = { width: 412, height: 839 }
const landscape = { width: 839, height: 412 }
const columnWide = { width: 512, height: 839 }
const portraitInsets: ScreenInsets = { top: 47, right: 0, bottom: 34, left: 0 }
const landscapeInsets: ScreenInsets = { top: 0, right: 47, bottom: 21, left: 47 }
const noInset: ScreenInsets = { top: 0, right: 0, bottom: 0, left: 0 }
const sideInsets: ScreenInsets = { top: 0, right: 47, bottom: 0, left: 47 }

const turns = [
  { name: 'portrait', viewport: portrait, insets: portraitInsets, percent: 100 },
  { name: 'landscape', viewport: landscape, insets: landscapeInsets, percent: 100 },
  { name: 'landscape at 200 %, over the whole width', viewport: landscape, insets: landscapeInsets, percent: 200 },
  {
    name: 'landscape at 200 %, a cut-out on one side only',
    viewport: landscape,
    insets: { ...landscapeInsets, right: 0 },
    percent: 200,
  },
  { name: 'a window as wide as the column', viewport: columnWide, insets: sideInsets, percent: 100 },
]

test.describe("006 the screen's edges (US3 AS-1, FR-017, research R10)", () => {
  for (const { name, open } of largeTextScreens) {
    test(`${name}: no control, text or list end under the system's bars, the corners or a cut-out, and no empty band`, async ({
      page,
    }) => {
      await open(page)
      await holdTheTime(page)

      const found = []
      for (const turn of turns) {
        await page.setViewportSize(turn.viewport)
        await setTextSize(page, turn.percent)
        await setScreenInsets(page, noInset)
        const before = await spaceAfterTheScrolledEnd(page)
        await setScreenInsets(page, turn.insets)
        const after = await spaceAfterTheScrolledEnd(page)
        found.push({
          turn: turn.name,
          emptyBand: before !== undefined && after !== undefined && after - before > turn.insets.bottom + 1,
          atTheStart: await partsInTheInsets(page, turn.insets, ScrolledTo.Start),
          atTheEnd: await partsInTheInsets(page, turn.insets, ScrolledTo.End),
        })
      }

      expect(found).toEqual(turns.map(({ name: turn }) => ({ turn, emptyBand: false, atTheStart: [], atTheEnd: [] })))
    })
  }

  test("the map's drawing reaches the sides, and its controls and its credit step inside them", async ({ page }) => {
    await page.setViewportSize(columnWide)
    await openTheBoardWithTheMap(page, { shown: true })
    await setScreenInsets(page, sideInsets)

    const credit = await boxOf(page.locator('.map-attribution'))
    const control = await boxOf(page.locator('.map-return'))
    const drawing = await boxOf(mapCanvas(page))
    expect(credit.x).toBeGreaterThanOrEqual(sideInsets.left)
    expect(control.x + control.width).toBeLessThanOrEqual(columnWide.width - sideInsets.right)
    expect({ x: drawing.x, width: drawing.width }).toEqual({ x: 0, width: columnWide.width })
    expect(await partsInTheInsets(page, sideInsets, ScrolledTo.Start)).toEqual([])
  })

  test('the list still ends above the map control, itself above the bottom bar (D73, D74)', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: false })
    await setScreenInsets(page, portraitInsets)

    const control = await boxOf(mapControl(page))
    expect(control.y + control.height).toBeLessThanOrEqual(portrait.height - portraitInsets.bottom)
    await expectTheEndAboveTheControl(page, page.locator('.board-scroller'))
  })

  test('with the map last, the bottom bar is counted once, under the map (rule 8, D73)', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveMap(page)
    await seedClientStore(page, { ...storeOf([]), mapShown: true })
    await page.goto(`/?map=last#token=${accessToken}`)
    await expect(rows(page).first()).toBeVisible()
    await expectTheMapDrawn(page)
    await setScreenInsets(page, portraitInsets)

    const control = await boxOf(mapControl(page))
    const panel = await boxOf(mapPanel(page))
    expect(control.y + control.height).toBeLessThanOrEqual(portrait.height - portraitInsets.bottom)
    expect(panel.y + panel.height).toBeLessThanOrEqual(control.y + scrollRoundingPixels)
    await expect(page.locator('.board-scroller')).toHaveCSS('padding-bottom', '0px')
  })

  test('a row reached with the keyboard is scrolled clear of the bottom bar', async ({ page }) => {
    await page.setViewportSize(landscape)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await setScreenInsets(page, landscapeInsets)

    const controls = page.locator('.settings-body button')
    for (let control = 0; control < (await controls.count()); control += 1) {
      await controls.nth(control).focus()
      const { y, height } = await boxOf(controls.nth(control))
      expect(y + height).toBeLessThanOrEqual(landscape.height - landscapeInsets.bottom + scrollRoundingPixels)
    }
  })

  test('the band of the header runs under the top bar, and no empty band is left at the bottom', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await setScreenInsets(page, portraitInsets)

    const drawn = await page.evaluate((top) => {
      const root = document.querySelector('#root')
      const header = document.querySelector('.board-header')
      const list = document.querySelector('.board-scroller')
      if (root === null || header === null || list === null) {
        return undefined
      }

      const strip = getComputedStyle(root, '::before')

      return {
        strip: strip.height,
        sameColour: strip.backgroundColor === getComputedStyle(header).backgroundColor,
        headerTop: header.getBoundingClientRect().top - top,
        listEnd: window.innerHeight - list.getBoundingClientRect().bottom,
      }
    }, portraitInsets.top)

    expect(drawn).toEqual({ strip: '47px', sameColour: true, headerTop: 0, listEnd: 0 })
  })
})
