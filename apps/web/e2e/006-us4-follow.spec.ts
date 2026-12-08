import { t } from '../src/i18n/t.ts'
import { waitForFrames } from './announcements.ts'
import { expect, test } from './api-fixtures.ts'
import { feedPositions, loseThePosition, tellPosition } from './fed-positions.ts'
import { holdTouch } from './gestures.ts'
import {
  belAirId,
  boxOf,
  centreOf,
  dragTheMap,
  mapCanvas,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
  overlap,
  pinchTheMap,
  riderDot,
  stopMarkers,
  tapAt,
  zoomOutBelowStreetLevel,
} from './map.ts'
import { aimAway, nearbyBodies, pill, reticle, riderPosition } from './place.ts'
import { applyTextSize } from './text-size.ts'
import { alsoOnWebkit } from './webkit-tags.ts'
import {
  metresPerDegreeOfLatitude,
  seriesMetres,
  stepMetres,
  steps,
  fairAccuracy,
  north,
  holdTheClock,
  openFollowing,
  lamp,
  expectFree,
  distanceFromTheCentre,
  expectTheMiddleThird,
  groundAt,
  controlInTheMap,
  circleWidth,
} from './follow.ts'

const requestsOfTheSeries = [
  { step: 6, metres: 0 },
  { step: 6, metres: 120 },
  { step: 12, metres: 120 },
  { step: 12, metres: 240 },
]

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US4 the map follows the rider (FR-027 to FR-033, SC-006, SC-008)', () => {
  test(
    'AS-4.1, AS-4.2: over 200 m the marker stays in the middle third with no touch, and the stops of each area come once',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      const { requests } = await openFollowing(page)
      await expect(lamp(page)).toBeVisible()
      await holdTheClock(page)
      const ground = await groundAt(page)

      for (let step = 1; step <= steps; step += 1) {
        await tellPosition(page, north(step * stepMetres))
        await page.clock.runFor(500)
        await expectTheMiddleThird(page, `half-way to step ${String(step)}`)
        await page.clock.runFor(500)
        await expectTheMiddleThird(page, `step ${String(step)}`)
      }

      expect((await groundAt(page)).y - ground.y).toBeGreaterThan(100)
      await expect(lamp(page)).toBeVisible()
      const areas = requests.stopBoxes.map((box) => JSON.stringify(box))
      expect(new Set(areas).size).toBe(areas.length)
    },
  )

  test('AS-4.3: a drag turns the follow mode off, the control shows it, and the same series no longer moves the map', async ({
    page,
  }) => {
    await openFollowing(page)
    await dragTheMap(page, 60, 40)
    await expectFree(page)
    await holdTheClock(page)
    const ground = await groundAt(page)
    const dot = centreOf(await boxOf(riderDot(page)))

    for (let step = 1; step <= steps; step += 1) {
      await tellPosition(page, north(step * stepMetres))
      await page.clock.runFor(1000)
    }

    expect(await groundAt(page)).toEqual(ground)
    expect(centreOf(await boxOf(riderDot(page))).y - dot.y).toBeLessThan(-100)
    await expectFree(page)
  })

  test('AS-4.4: a tap brings the map back at the zoom of the rider and it follows; a second one takes the opening framing', async ({
    page,
  }) => {
    await openFollowing(page, fairAccuracy)
    const opening = await circleWidth(page)
    await pinchTheMap(page, 70, 110)
    await expectFree(page)
    await dragTheMap(page, 50, 30)
    await page.clock.fastForward(1000)
    const chosen = await circleWidth(page)
    expect(chosen).toBeGreaterThan(opening * 1.2)

    await page.locator('.map-return').tap()
    await expect(lamp(page)).toBeVisible()
    await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
    expect(await circleWidth(page)).toBeCloseTo(chosen, 0)

    await page.locator('.map-return').tap()
    await expect.poll(() => circleWidth(page)).toBeCloseTo(opening, 0)
    await expect(lamp(page)).toBeVisible()
    expect(await distanceFromTheCentre(page)).toBeLessThan(2)
  })

  test('a finger that still moves the map keeps it free, the control tapped meanwhile or not', async ({ page }) => {
    await openFollowing(page)
    const cdp = await page.context().newCDPSession(page)
    const held = await holdTouch(cdp, centreOf(await boxOf(mapCanvas(page))), { restsBeforeLift: true })
    await held.moveBy(60, 40)
    await expectFree(page)
    await waitForFrames(page)
    await waitForFrames(page)

    await page.locator('.map-return').dispatchEvent('click')
    await expect(lamp(page)).toBeVisible()
    await held.moveBy(90, 60)
    await expectFree(page)
    await held.lift()
    await page.clock.fastForward(1000)
    await expectFree(page)
  })

  test('AS-4.4: from a zoom too far out to show the stops, one tap takes the opening framing', async ({ page }) => {
    await openFollowing(page, fairAccuracy)
    const opening = await circleWidth(page)
    await zoomOutBelowStreetLevel(page, page.getByText(t('map.zoomHint')))
    await page.clock.fastForward(1000)

    await page.locator('.map-return').tap()

    await expect.poll(() => circleWidth(page)).toBeCloseTo(opening, 0)
    await expect(lamp(page)).toBeVisible()
  })

  test('a position that comes while the map returns keeps the zoom it was going to', async ({ page }) => {
    await openFollowing(page, fairAccuracy)
    const opening = await circleWidth(page)
    await pinchTheMap(page, 70, 110)
    await dragTheMap(page, 50, 30)
    await page.clock.fastForward(1000)
    await page.locator('.map-return').tap()
    await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
    await holdTheClock(page)

    await page.locator('.map-return').tap()
    await page.clock.runFor(100)
    await tellPosition(page, north(90, 20))
    await page.clock.runFor(100)
    await tellPosition(page, north(92, fairAccuracy))
    await page.clock.runFor(1500)

    expect(await circleWidth(page)).toBeCloseTo(opening, 0)
  })

  test(
    'FR-029, SC-007: positions that scatter within their accuracy leave the map still, and the marker shows each',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await openFollowing(page, 15)
      await holdTheClock(page)
      const ground = await groundAt(page)
      const start = centreOf(await boxOf(riderDot(page)))

      for (const metres of [9, -8, 12, -14, 4, -3, 14]) {
        await tellPosition(page, north(metres, 15))
        await page.clock.runFor(1000)
        expect(await groundAt(page)).toEqual(ground)
        const { y } = centreOf(await boxOf(riderDot(page)))
        expect((start.y - y) * (600 / 412)).toBeCloseTo(metres, -1)
      }
    },
  )

  test('AS-4.7: a lost position is said, the map waits with its follow mode on, then follows the one found', async ({
    page,
  }) => {
    await openFollowing(page)
    await page.evaluate(() => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: 90, absolute: true }))
    })
    await expect(markers(page, 'rider').locator('.map-rider-heading')).toHaveCount(1)

    await loseThePosition(page)
    await expect(page.getByText(t('map.lastKnown'))).toBeVisible()
    await expect(markers(page, 'rider').locator('.map-last-known-ring')).toBeVisible()
    await expect(markers(page, 'rider').locator('.map-rider-heading')).toHaveCount(0)
    await expect(lamp(page)).toBeVisible()
    await page.clock.fastForward(20_000)

    await tellPosition(page, north(seriesMetres))
    await expect(page.getByText(t('map.lastKnown'))).toHaveCount(0)
    await expect(markers(page, 'rider').locator('.map-rider-disc')).toBeVisible()
    await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
  })

  test('a touch that stops the map on its way back: the next position brings it to the rider', async ({ page }) => {
    await openFollowing(page)
    await dragTheMap(page, 100, 60)
    await page.clock.fastForward(1000)
    await expectFree(page)
    await holdTheClock(page)

    await page.locator('.map-return').tap()
    await page.clock.runFor(50)
    const canvas = await boxOf(mapCanvas(page))
    await page.touchscreen.tap(canvas.x + 30, canvas.y + canvas.height / 2)
    await page.clock.runFor(500)
    await expect(lamp(page)).toBeVisible()
    expect(await distanceFromTheCentre(page)).toBeGreaterThan(30)

    await tellPosition(page, north(1))
    await page.clock.runFor(1100)
    expect(await distanceFromTheCentre(page)).toBeLessThan(2)
    await expect(lamp(page)).toBeVisible()
  })

  test('a stop tapped while the map follows still opens', async ({ page }) => {
    await openFollowing(page)
    const letter = stopMarkers(page, belAirId).filter({ hasText: 'A' })
    await holdTheClock(page)
    await tellPosition(page, north(-30))
    await page.clock.runFor(200)

    await tapAt(page, letter)
    await page.clock.runFor(150)
    await tellPosition(page, north(-60))
    await page.clock.runFor(200)

    await expect(page.getByRole('heading', { level: 1, name: 'Bel-Air' })).toBeVisible()
  })

  for (const shown of [true, false]) {
    test(`AS-5.7, SC-008: the same series asks for the same departures at the same moments, ${shown ? 'the map following' : 'without the map'}`, async ({
      page,
    }) => {
      const bodies = nearbyBodies(page)
      await feedPositions(page, riderPosition)
      await openTheBoardWithTheMap(page, { shown })
      await holdTheClock(page)
      await tellPosition(page, north(1))
      const asked: { step: number; metres: number }[] = []

      for (let step = 1; step <= 15; step += 1) {
        const before = bodies.length
        await tellPosition(page, north(step * 2 * stepMetres))
        await page.clock.runFor(1000)
        await page.clock.fastForward(9000)
        await page.clock.runFor(100)
        asked.push(
          ...bodies.slice(before).map(({ latitude }) => ({
            step,
            metres: Math.round((Number(latitude) - riderPosition.latitude) * metresPerDegreeOfLatitude),
          })),
        )
      }

      expect(asked).toEqual(requestsOfTheSeries)
    })
  }

  for (const percent of [100, 200]) {
    test(`at ${String(percent)} % the control keeps its size in its two states, and nothing on the map covers another (rules 1 and 10)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 412, height: 915 })
      await openFollowing(page)
      await applyTextSize(page, percent)
      await page.clock.fastForward(1000)
      await expect(lamp(page)).toBeVisible()
      const following = await boxOf(page.locator('.map-return'))
      const placeInTheMap = await controlInTheMap(page)
      const round = await boxOf(lamp(page))
      expect(round.width / following.width).toBeCloseTo(0.7, 1)

      await loseThePosition(page)
      const chip = page.locator('.map-chip-last-known')
      await expect(chip).toBeVisible()
      const credit = await boxOf(page.locator('.map-attribution'))
      expect(overlap(await boxOf(chip), following)).toBe(false)
      expect(overlap(await boxOf(chip), credit)).toBe(false)

      await aimAway(page, 70, 30)
      const free = await boxOf(page.locator('.map-return'))
      const shownPill = await boxOf(pill(page))
      expect(await controlInTheMap(page)).toEqual(placeInTheMap)
      await expect(markers(page, 'rider').locator('.map-last-known-ring')).toHaveCount(1)

      if (percent === 200) {
        await expect(chip).toBeHidden()
      } else {
        await expect(chip).toBeVisible()
        expect(overlap(await boxOf(chip), shownPill)).toBe(false)
        expect(overlap(await boxOf(chip), await boxOf(reticle(page)))).toBe(false)
      }

      expect(overlap(free, shownPill)).toBe(false)
      expect(overlap(free, credit)).toBe(false)
    })
  }
})
