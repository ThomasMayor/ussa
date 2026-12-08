import type { Page } from '@playwright/test'
import { expect, test } from './api-fixtures.ts'
import { feedPositions, type FedPosition, tellPosition } from './fed-positions.ts'
import {
  belAirId,
  boxOf,
  centreOf,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
  riderDot,
  stopAwayFromTheRiderId,
  stopMarkers,
} from './map.ts'
import { riderPosition } from './place.ts'
import { alsoOnWebkit } from './webkit-tags.ts'

const metresPerDegreeOfLatitude = 111_195
const openingMetresPerPixel = 600 / 412
const insideTheStillZone = 60
const frame = 16
const roundingMetres = 1.5

function north(metres: number, options: Partial<FedPosition> = {}): FedPosition {
  return {
    latitude: riderPosition.latitude + metres / metresPerDegreeOfLatitude,
    longitude: riderPosition.longitude,
    accuracy: insideTheStillZone,
    ...options,
  }
}

async function openOnAStillMap(page: Page, options: Partial<FedPosition> = {}) {
  await feedPositions(page, north(0, options))
  await openTheBoardWithTheMap(page, { shown: true })
  await expect(stopMarkers(page, belAirId).first()).toBeVisible()
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
  await tellPosition(page, north(0, options))
  await page.clock.runFor(1000)
  const start = centreOf(await boxOf(riderDot(page)))

  return async () => {
    const { x, y } = centreOf(await boxOf(riderDot(page)))

    return { north: (start.y - y) * openingMetresPerPixel, east: (x - start.x) * openingMetresPerPixel }
  }
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US5 the marker moves the way the rider does (FR-023 to FR-026, SC-007)', () => {
  test(
    'AS-5.1, AS-5.2: it travels to the position, on the way and never beyond, and rests on it within a second',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      const metres = await openOnAStillMap(page)
      await tellPosition(page, north(28))
      const path: number[] = []

      for (let elapsed = 0; elapsed < 1000; elapsed += 100) {
        await page.clock.runFor(100)
        const drawn = await metres()
        expect(Math.abs(drawn.east)).toBeLessThan(roundingMetres)
        path.push(drawn.north)
      }

      const largestStep = Math.max(...path.map((at, step) => at - (path[step - 1] ?? 0)))
      expect(path).toEqual([...path].sort((one, other) => one - other))
      expect(path[4]).toBeGreaterThan(14 - 2 * roundingMetres)
      expect(path[4]).toBeLessThan(14 + 2 * roundingMetres)
      expect(largestStep).toBeLessThan(2.8 + 2 * roundingMetres)
      expect(Math.max(...path)).toBeLessThan(28 + roundingMetres)
      await page.clock.runFor(2 * frame)
      expect((await metres()).north).toBeCloseTo(28, -0.5)
      const rest = await metres()
      await page.clock.runFor(3000)
      expect(await metres()).toEqual(rest)
    },
  )

  test('AS-5.2: a position during the movement carries it on from the point drawn, with no jump and no growing delay', async ({
    page,
  }) => {
    const metres = await openOnAStillMap(page)

    for (let step = 1; step <= 10; step += 1) {
      const before = (await metres()).north
      await tellPosition(page, north(step * 4))
      expect(Math.abs((await metres()).north - before)).toBeLessThan(roundingMetres)
      await page.clock.runFor(400)
      const drawn = (await metres()).north
      expect(drawn).toBeLessThan(step * 4 + roundingMetres)
      expect(drawn).toBeGreaterThan((step - 1) * 4 - 2 * roundingMetres)
    }
  })

  for (const { name, first, next } of [
    { name: 'far from the last one', first: {}, next: north(130) },
    { name: 'after a rough one', first: { accuracy: 140 }, next: north(25) },
  ]) {
    test(`AS-5.3: a position ${name} is shown directly`, async ({ page }) => {
      const metres = await openOnAStillMap(page, first)
      const ground = centreOf(await boxOf(stopMarkers(page, stopAwayFromTheRiderId)))
      await tellPosition(page, next)
      await page.clock.runFor(2 * frame)

      const moved = centreOf(await boxOf(stopMarkers(page, stopAwayFromTheRiderId))).y - ground.y
      const shown = (await metres()).north + moved * openingMetresPerPixel
      const expected = (next.latitude - riderPosition.latitude) * metresPerDegreeOfLatitude
      expect(Math.abs(shown - expected)).toBeLessThan(2 * roundingMetres)
    })
  }

  test('AS-5.3: a position found again after more than 5 s is shown directly', async ({ page }) => {
    const metres = await openOnAStillMap(page)
    await page.clock.runFor(6000)
    await tellPosition(page, north(25))
    await page.clock.runFor(2 * frame)

    expect(Math.abs((await metres()).north - 25)).toBeLessThan(roundingMetres)
  })

  test(
    'AS-5.4, FR-025: with reduced motion each position is shown directly, and the map that follows moves at once',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const metres = await openOnAStillMap(page)
      await tellPosition(page, north(25))
      await page.clock.runFor(2 * frame)
      expect(Math.abs((await metres()).north - 25)).toBeLessThan(roundingMetres)

      const ground = centreOf(await boxOf(stopMarkers(page, stopAwayFromTheRiderId)))
      await tellPosition(page, north(90, { accuracy: 12 }))
      await page.clock.runFor(2 * frame)
      expect(centreOf(await boxOf(stopMarkers(page, stopAwayFromTheRiderId))).y - ground.y).toBeGreaterThan(40)
      expect(Math.abs((await metres()).north)).toBeLessThan(roundingMetres)
    },
  )

  test('AS-5.5: a poor position keeps its circle around the marker while it moves', async ({ page }) => {
    await openOnAStillMap(page, { accuracy: 140 })
    await tellPosition(page, north(25, { accuracy: 140 }))

    for (let part = 0; part < 4; part += 1) {
      await page.clock.runFor(200)
      const circle = centreOf(await boxOf(markers(page, 'rider').locator('.map-rider-accuracy')))
      const dot = centreOf(await boxOf(riderDot(page)))
      expect(Math.hypot(circle.x - dot.x, circle.y - dot.y)).toBeLessThan(1)
    }
  })

  test('AS-5.6, FR-026: the marker is a navy disc with a cream ring and centre, round where the stops are square', async ({
    page,
  }, testInfo) => {
    await openOnAStillMap(page)
    const dark = testInfo.project.name === 'dark'
    const cream = dark ? 'rgb(246, 241, 231)' : 'rgb(251, 246, 236)'
    const marker = markers(page, 'rider')

    await expect(marker.locator('.map-rider-disc')).toHaveCSS('fill', dark ? 'rgb(29, 63, 143)' : 'rgb(16, 48, 107)')
    await expect(marker.locator('.map-rider-disc')).toHaveCSS('stroke', cream)
    await expect(marker.locator('.map-rider-centre')).toHaveCSS('fill', cream)
    expect((await boxOf(riderDot(page))).width).toBeCloseTo(24, 0)
  })
})
