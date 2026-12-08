import { t } from '../src/i18n/t.ts'
import { rows, waitForFrames } from './announcements.ts'
import { expect, test } from './api-fixtures.ts'
import { feedPositions, tellPosition, watchesRunning } from './fed-positions.ts'
import { menuEntry, openTheMenu } from './header.ts'
import { setScreenInsets } from './insets.ts'
import {
  boxOf,
  centreOf,
  dragTheMap,
  expectTheMapDrawn,
  letTheListSettle,
  mapCanvas,
  mapControl,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
  showTheMap,
} from './map.ts'
import {
  aimAway,
  backToMyPosition,
  chooseTheAimedPoint,
  nearbyBodies,
  pill,
  placeBand,
  riderPosition,
} from './place.ts'
import { maison, placeOpen } from './saved-places.ts'
import { nearbyChoice, openFavouritesFromTheMenu, openStartFromTheMenu } from './start.ts'
import {
  north,
  holdTheClock,
  openFollowing,
  lamp,
  expectFree,
  offsetFromTheCentre,
  distanceFromTheCentre,
  groundAt,
} from './follow.ts'

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US4 what the follow mode keeps: the view, the place, the turned screen (FR-029, FR-030, FR-033)', () => {
  test('AS-4.8, FR-033: back on the board, the map has the view and the follow state it had', async ({ page }) => {
    await openFollowing(page)
    await dragTheMap(page, 60, 40)
    await page.clock.fastForward(1000)
    const ground = await groundAt(page)

    await openTheMenu(page)
    await menuEntry(page, t('help.title')).tap()
    await expect(mapCanvas(page)).toHaveCount(0)
    await page.goBack()
    await expectTheMapDrawn(page)
    await expectFree(page)
    const back = await groundAt(page)
    expect(Math.hypot(back.x - ground.x, back.y - ground.y)).toBeLessThan(2)

    await tellPosition(page, north(30))
    await page.clock.fastForward(1500)
    await waitForFrames(page)
    const after = await groundAt(page)
    expect(Math.hypot(after.x - ground.x, after.y - ground.y)).toBeLessThan(2)
  })

  test('FR-033: the board left while the map still coasts after a flick: back on it, the map is free where it was', async ({
    page,
  }) => {
    await openFollowing(page)
    await holdTheClock(page)
    const cdp = await page.context().newCDPSession(page)
    const start = centreOf(await boxOf(mapCanvas(page)))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })

    for (let step = 1; step <= 6; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: start.x + 15 * step, y: start.y + 10 * step }],
      })
      await page.clock.runFor(16)
    }

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.clock.runFor(48)
    await expectFree(page)
    await openTheMenu(page)
    await menuEntry(page, t('help.title')).tap()
    await expect(mapCanvas(page)).toHaveCount(0)
    await page.clock.resume()
    await page.goBack()
    await expectTheMapDrawn(page)

    await expectFree(page)
    expect(await distanceFromTheCentre(page)).toBeGreaterThan(50)
  })

  test('a map hidden then shown opens again around the rider and follows them', async ({ page }) => {
    await openFollowing(page)
    await dragTheMap(page, 60, 40)
    await expectFree(page)

    await mapControl(page).tap()
    await expect(mapCanvas(page)).toHaveCount(0)
    await letTheListSettle(page)
    await showTheMap(page)

    await expect(lamp(page)).toBeVisible()
    expect(await distanceFromTheCentre(page)).toBeLessThan(2)
  })

  test('AS-4.6, FR-030: around a place nothing follows the rider, a second point can be chosen, and leaving it follows again', async ({
    page,
  }) => {
    await openFollowing(page)
    await aimAway(page)
    await chooseTheAimedPoint(page)
    await expect(rows(page).first()).toBeVisible()
    expect(await watchesRunning(page)).toBe(0)
    await expect(page.locator('.map-return-place')).toBeVisible()
    await expect(lamp(page)).toHaveCount(0)
    const first = await placeBand(page).innerText()
    const ground = await groundAt(page)
    await page.clock.fastForward(5000)
    await waitForFrames(page)
    expect(await groundAt(page)).toEqual(ground)

    await aimAway(page, -90, -50)
    const bodies = nearbyBodies(page)
    await page.clock.fastForward(1000)
    await pill(page).tap()
    await expect.poll(() => bodies.length).toBe(1)
    await expect(placeBand(page)).toBeVisible()
    expect(first).not.toBe('')

    await backToMyPosition(page).tap()
    await tellPosition(page, north(0))
    await expect(lamp(page)).toBeVisible()
    await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
  })

  test('FR-030, FR-033: the view left around the rider is given back neither around a saved place nor after it', async ({
    page,
  }) => {
    await feedPositions(page, riderPosition)
    await openTheBoardWithTheMap(page, { shown: true, store: { favourites: [maison] } })
    await dragTheMap(page, 80, 50)
    await expectFree(page)

    await openFavouritesFromTheMenu(page)
    await placeOpen(page, maison).tap()
    await expect(placeBand(page)).toBeVisible()
    await expectTheMapDrawn(page)
    const canvas = centreOf(await boxOf(mapCanvas(page)))
    const pin = await boxOf(markers(page, 'place'))
    expect(Math.abs(pin.x + pin.width / 2 - canvas.x)).toBeLessThan(2)
    await expect(page.locator('.map-return-place')).toBeVisible()

    await openStartFromTheMenu(page)
    await nearbyChoice(page).tap()
    await tellPosition(page, north(0))
    await expectTheMapDrawn(page)
    await expect(lamp(page)).toBeVisible()
    await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
  })

  test('FR-029, AS-4.5: a turned screen keeps the follow mode on with the marker centred, and off with the same point; a change of theme too', async ({
    page,
  }, testInfo) => {
    const portrait = { width: 412, height: 915 }
    const turned = { width: 915, height: 700 }
    await page.setViewportSize(portrait)
    await openFollowing(page)

    for (const [size, metres] of [
      [turned, 8],
      [portrait, 0],
      [turned, 9],
      [portrait, 1],
    ] as const) {
      const { height } = await boxOf(mapCanvas(page))
      await tellPosition(page, north(metres))
      await expect.poll(() => distanceFromTheCentre(page)).toBeGreaterThan(4)
      await page.setViewportSize(size)
      await expect.poll(async () => (await boxOf(mapCanvas(page))).height).not.toBe(height)
      await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
      await expect(lamp(page)).toBeVisible()
    }

    await page.emulateMedia({ colorScheme: testInfo.project.name === 'dark' ? 'light' : 'dark' })
    await waitForFrames(page)
    await expect(lamp(page)).toBeVisible()
    expect(await distanceFromTheCentre(page)).toBeLessThan(2)

    await letTheListSettle(page)
    await dragTheMap(page, 60, 40)
    await page.clock.fastForward(1000)
    await expectFree(page)
    const before = await offsetFromTheCentre(page)

    for (const size of [turned, portrait]) {
      await page.setViewportSize(size)
      await expect
        .poll(async () => {
          const { x, y } = await offsetFromTheCentre(page)

          return Math.hypot(x - before.x, y - before.y)
        })
        .toBeLessThan(3)
      await expectFree(page)
    }
  })

  test("a cut-out on one side: the marker rests at the centre of what the rider sees, the map's drawing behind it", async ({
    page,
  }) => {
    const left = 60
    await page.setViewportSize({ width: 512, height: 839 })
    await setScreenInsets(page, { top: 0, right: 0, bottom: 34, left })
    await openFollowing(page)

    const { x, y } = await offsetFromTheCentre(page)
    expect(x).toBeCloseTo(left / 2, 0)
    expect(Math.abs(y)).toBeLessThan(2)
    await expect(pill(page)).toHaveCount(0)
  })
})
