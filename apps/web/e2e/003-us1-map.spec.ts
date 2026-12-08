import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { accessToken, expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import {
  boxOf,
  centreOf,
  dragTheMap,
  expectTheEndAboveTheControl,
  expectTheMapDrawn,
  mapCanvas,
  mapControl,
  mapEntryPattern,
  mapPanel,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
  overlap,
  pinchTheMap,
  riderDot,
  scrollRoundingPixels,
  showTheMap,
  stopAwayFromTheRiderId,
  stopMarkers,
  zoomOutBelowStreetLevel,
} from './map.ts'
import { serveMap } from './map-fixtures.ts'
import { fullRowsShown } from './row-layout.ts'
import { storeOf } from './start.ts'
import { seedClientStore } from './store.ts'
import { applyTextSize } from './text-size.ts'
import { alsoOnWebkit, alsoOnWebkitTurned } from './webkit-tags.ts'

const openingMetersPerPixel = 600 / 412
const minimumTargetPixels = 48
const designFrame = { width: 412, height: 915 }

async function dotOffsetFromTheCentre(page: Page): Promise<{ x: number; y: number }> {
  const panel = centreOf(await boxOf(mapCanvas(page)))
  const dot = centreOf(await boxOf(riderDot(page)))

  return { x: dot.x - panel.x, y: dot.y - panel.y }
}

async function turnThePhone(page: Page, alpha: number): Promise<void> {
  await page.evaluate((angle) => {
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: angle, absolute: true }))
  }, alpha)
}

const positionTold = 'test-position'

async function openWithoutAPosition(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
  await serveMap(page)
  await seedClientStore(page, { ...storeOf([]), mapShown: true })
  await page.addInitScript((told) => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      configurable: true,
      value: (_done: PositionCallback, failed?: PositionErrorCallback) => {
        failed?.({ code: 2, message: 'unavailable', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
      },
    })
    Object.defineProperty(navigator.geolocation, 'watchPosition', {
      configurable: true,
      value: (done: PositionCallback) => {
        window.addEventListener(told, () => {
          const coords = {
            latitude: 46.2102,
            longitude: 6.1424,
            accuracy: 12,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          }
          done({
            coords: { ...coords, toJSON: () => coords },
            timestamp: Date.now(),
            toJSON: () => coords,
          })
        })

        return 1
      },
    })
  }, positionTold)
  await openActivated(page)
  await expect(page.getByRole('heading', { name: t('state.noFix.title') })).toBeVisible()
  await expectTheMapDrawn(page)
}

async function tellThePosition(page: Page): Promise<void> {
  await page.evaluate((told) => window.dispatchEvent(new Event(told)), positionTold)
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('003 US1 the map on the nearby board (FR-001 to FR-008, AS-1.1, AS-1.2, AS-1.7, AS-1.8)', () => {
  test(
    'AS-1.1: a tap on the control shows the map under the header, the dot at its centre, the rows beside it',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      const { requests } = await openTheBoardWithTheMap(page, { shown: false })
      await expect(mapPanel(page)).toHaveCount(0)

      await showTheMap(page)

      const panel = await boxOf(mapPanel(page))
      const header = await boxOf(page.locator('.board-header'))
      const offset = await dotOffsetFromTheCentre(page)
      expect(panel.y).toBeCloseTo(header.y + header.height, 0)
      expect(panel.height / (page.viewportSize()?.height ?? 1)).toBeCloseTo(0.4, 1)
      expect(Math.hypot(offset.x, offset.y)).toBeLessThan(2)
      expect(await fullRowsShown(page)).toBeGreaterThanOrEqual(3)
      expect(requests.tiles.length).toBeGreaterThan(0)

      await page.getByRole('button', { name: t('board.view.byStop'), exact: true }).tap()
      await expect(page.locator('.stop-group').first()).toBeVisible()
      await expectTheMapDrawn(page)
    },
  )

  test('AS-1.2: the dot has no triangle without a heading, and one that follows the phone when it gives it', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const heading = markers(page, 'rider').locator('.map-rider-heading')
    await expect(riderDot(page)).toBeVisible()
    await expect(heading).toHaveCount(0)

    await turnThePhone(page, 90)
    await expect(heading).toHaveCSS('transform', 'matrix(0, -1, 1, 0, 0, 0)')

    await page.clock.fastForward(1000)
    await turnThePhone(page, 270)
    await expect(heading).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
  })

  test('the triangle turns in a short motion, and at once when the phone asks for less motion (001 FR-035)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const heading = markers(page, 'rider').locator('.map-rider-heading')
    await turnThePhone(page, 90)
    await expect(heading).toHaveCSS('transition-duration', '0.2s')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(heading).toHaveCSS('transition-duration', '0s')
  })

  test('AS-1.7: "back to me" centres the map on the rider again after a drag', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })

    await dragTheMap(page, 90, 60)
    await expect.poll(async () => (await dotOffsetFromTheCentre(page)).x).toBeGreaterThan(60)

    await page.locator('.map-return').tap()

    await expect
      .poll(async () => {
        const offset = await dotOffsetFromTheCentre(page)

        return Math.hypot(offset.x, offset.y)
      })
      .toBeLessThan(2)
  })

  test(
    'AS-1.8: the map is drawn from the recorded pieces, with the OpenStreetMap attribution on it',
    { tag: [alsoOnWebkit, alsoOnWebkitTurned] },
    async ({ page }) => {
      const { requests } = await openTheBoardWithTheMap(page, { shown: true })

      await expect(mapPanel(page).locator('.map-attribution')).toHaveText(t('map.attribution'))
      await expect(mapPanel(page).locator('.map-attribution')).toBeVisible()
      expect(requests.tiles).toContain('14-8471-5815')
      await expect.poll(async () => (await mapCanvas(page).screenshot()).byteLength).toBeGreaterThan(20_000)
    },
  )

  for (const percent of [100, 130, 200]) {
    test(`the attribution keeps the lowest row of the map to itself at ${String(percent)} % (rule 14)`, async ({
      page,
    }) => {
      await page.setViewportSize(designFrame)
      await openTheBoardWithTheMap(page, { shown: true })
      await applyTextSize(page, percent)
      await expectTheMapDrawn(page)
      await zoomOutBelowStreetLevel(page, page.getByText(t('map.zoomHint')))
      const attribution = await boxOf(mapPanel(page).locator('.map-attribution'))
      const panel = await boxOf(mapPanel(page))

      expect(overlap(attribution, await boxOf(page.locator('.map-return')))).toBe(false)
      expect(overlap(attribution, await boxOf(page.locator('.map-chips')))).toBe(false)
      expect(attribution.y + attribution.height).toBeLessThanOrEqual(panel.y + panel.height)
      expect(attribution.x + attribution.width).toBeLessThanOrEqual(panel.x + panel.width)
    })
  }

  test('a poor position shows its accuracy around the dot, a good one does not (edge case)', async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ latitude: 46.2047, longitude: 6.143, accuracy: 180 })
    await openTheBoardWithTheMap(page, { shown: true })
    const circle = await boxOf(markers(page, 'rider').locator('.map-rider-accuracy'))

    expect(circle.width).toBeCloseTo((2 * 180) / openingMetersPerPixel, -1)

    await context.setGeolocation({ latitude: 46.2047, longitude: 6.143, accuracy: 12 })
    await expect(markers(page, 'rider').locator('.map-rider-accuracy')).toHaveCount(0)
  })

  test('the dot follows the rider as they walk, while the board keeps its 60 s rule (edge case)', async ({
    page,
    context,
  }) => {
    const nearby: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('/v1/nearby')) {
        nearby.push(request.url())
      }
    })
    await openTheBoardWithTheMap(page, { shown: true })
    const asked = nearby.length
    const eastOfTheGround = async () => {
      const dot = centreOf(await boxOf(riderDot(page)))
      const ground = centreOf(await boxOf(stopMarkers(page, stopAwayFromTheRiderId)))

      return dot.x - ground.x
    }

    await expect(stopMarkers(page, stopAwayFromTheRiderId)).toBeVisible()
    const before = await eastOfTheGround()

    await context.setGeolocation({ latitude: 46.2047, longitude: 6.14339, accuracy: 12 })

    await expect(async () => {
      const walked = (await eastOfTheGround()) - before
      expect(walked).toBeGreaterThan(30 / openingMetersPerPixel - 3)
      expect(walked).toBeLessThan(30 / openingMetersPerPixel + 3)
    }).toPass()
    expect(nearby).toHaveLength(asked)
  })

  test('a drag and a pinch on the map move the map alone: no scroll, no pull to refresh, no row swipe (FR-008)', async ({
    page,
  }) => {
    const nearby: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('/v1/nearby')) {
        nearby.push(request.url())
      }
    })
    await openTheBoardWithTheMap(page, { shown: true })
    const asked = nearby.length
    const scroller = page.getByTestId('board-scroller')
    const lettersBefore = await markers(page, 'platform').count()

    await dragTheMap(page, 0, 140)
    await dragTheMap(page, -160, 0)
    await pinchTheMap(page, 70, 230)

    await expect.poll(() => markers(page, 'platform').count()).toBeGreaterThan(lettersBefore)
    expect(await scroller.evaluate((element) => element.scrollTop)).toBe(0)
    expect((await boxOf(page.locator('.pull-indicator'))).height).toBe(0)
    await expect(page.locator('.line-actions')).toHaveCount(0)
    await expect(rows(page).first().locator('.way-out-row')).toHaveCSS('transform', 'none')
    expect(nearby).toHaveLength(asked)
  })

  test('the room of the map is kept from the first paint, so the rows do not move when it draws (rule 6)', async ({
    page,
  }) => {
    await page.route(mapEntryPattern, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200))
      await route.continue()
    })
    await openTheBoardWithTheMap(page, { shown: true, awaitsTheDrawing: false })
    await expect(mapPanel(page)).toBeVisible()
    await expect(page.locator('.map-loading')).toBeVisible()
    await expect(mapCanvas(page)).toHaveCount(0)
    const waiting = await boxOf(page.getByTestId('board-scroller'))
    const reserved = await boxOf(mapPanel(page))

    await expectTheMapDrawn(page)

    expect(await boxOf(page.getByTestId('board-scroller'))).toEqual(waiting)
    expect(await boxOf(mapPanel(page))).toEqual(reserved)
  })

  test('the list runs under the control and its end, scrolled down, ends above it; the control keeps its place and size (rules 5 and 8, docs/debt.md D73)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: false })
    const hidden = await boxOf(mapControl(page))

    expect(hidden.width).toBeGreaterThanOrEqual(minimumTargetPixels)
    expect(hidden.height).toBeGreaterThanOrEqual(minimumTargetPixels)
    await expectTheEndAboveTheControl(page, page.getByTestId('board-scroller'))

    await showTheMap(page)
    expect(await boxOf(mapControl(page))).toEqual(hidden)
    expect((await boxOf(page.locator('.map-return'))).width).toBeGreaterThanOrEqual(minimumTargetPixels)
    await expectTheEndAboveTheControl(page, page.getByTestId('board-scroller'))
  })

  test('a row reached with the keyboard under the control is scrolled clear of it (rule 8, docs/debt.md D73)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: false })
    const control = await boxOf(mapControl(page))
    const openers = rows(page).locator('button')
    const openerBoxes = await openers.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect()))
    const covered = openerBoxes.findIndex(
      (box, at) => at > 0 && box.bottom > control.y && box.top < control.y + control.height,
    )
    expect(covered).toBeGreaterThan(0)

    await openers.nth(covered - 1).evaluate((button) => {
      button.focus({ preventScroll: true })
    })
    await page.keyboard.press('Tab')

    await expect(openers.nth(covered)).toBeFocused()
    const reached = await boxOf(openers.nth(covered))
    expect(reached.y + reached.height).toBeLessThanOrEqual(control.y + scrollRoundingPixels)
  })

  test('at 200 % the rows win: the first row stays whole beside the map, or the map is not drawn (rule 9)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await applyTextSize(page, 200)

    await expect.poll(() => fullRowsShown(page)).toBeGreaterThanOrEqual(1)
    const control = await boxOf(mapControl(page))
    expect(control.width).toBeGreaterThanOrEqual(2 * minimumTargetPixels)
    const first = await boxOf(rows(page).first())
    const scroller = await boxOf(page.getByTestId('board-scroller'))
    expect(first.y + first.height).toBeLessThanOrEqual(scroller.y + scroller.height + 0.5)
    expect(first.y + first.height).toBeLessThanOrEqual(control.y + 0.5)
  })

  test('with the hand-test switch, the map comes last and ends above the control (rule 8, docs/debt.md D73)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await serveMap(page)
    await seedClientStore(page, { ...storeOf([]), mapShown: true })
    await page.goto(`/?map=last#token=${accessToken}`)
    await expect(rows(page).first()).toBeVisible()
    await expectTheMapDrawn(page)

    const control = await boxOf(mapControl(page))
    const panel = await boxOf(mapPanel(page))
    const scroller = await boxOf(page.getByTestId('board-scroller'))
    expect(scroller.y + scroller.height).toBeLessThanOrEqual(panel.y + 0.5)
    expect(panel.y + panel.height).toBeLessThanOrEqual(control.y + 0.5)
    expect(
      await page.getByTestId('board-scroller').evaluate((element) => getComputedStyle(element).paddingBottom),
    ).toBe('0px')
  })

  test('a map opened without a position centres on the rider at the first fix (rule 2)', async ({ page }) => {
    await openWithoutAPosition(page)
    await expect(markers(page, 'rider')).toHaveCount(0)

    await tellThePosition(page)

    await expect(rows(page).first()).toBeVisible()
    await expect(riderDot(page)).toBeVisible()
    await expect
      .poll(async () => {
        const offset = await dotOffsetFromTheCentre(page)

        return Math.hypot(offset.x, offset.y)
      })
      .toBeLessThan(2)
    await expect(page.locator('.map-return')).toBeVisible()
  })

  test('a map that the rider moved before the first fix stays where they put it, with "back to me" (rule 2)', async ({
    page,
  }) => {
    await openWithoutAPosition(page)
    await dragTheMap(page, 0, -90)
    await page.clock.fastForward(1000)

    await tellThePosition(page)

    await expect(rows(page).first()).toBeVisible()
    await expect(page.locator('.map-return')).toBeVisible()
    await page.clock.fastForward(1000)
    const canvas = await boxOf(mapCanvas(page))
    const dot = await markers(page, 'rider').locator('.map-rider-dot').boundingBox()
    const fromTheCentre = dot === null ? Number.POSITIVE_INFINITY : Math.abs(centreOf(dot).y - centreOf(canvas).y)
    expect(fromTheCentre).toBeGreaterThan(40)

    await page.locator('.map-return').tap()
    await expect
      .poll(async () => {
        const offset = await dotOffsetFromTheCentre(page)

        return Math.hypot(offset.x, offset.y)
      })
      .toBeLessThan(2)
  })

  test('hiding the map removes it and gives the rows their room back', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const beside = await fullRowsShown(page)

    await mapControl(page).tap()

    await expect(mapPanel(page)).toHaveCount(0)
    await expect.poll(() => fullRowsShown(page)).toBeGreaterThan(beside)
  })
})
