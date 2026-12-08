import type { Page } from '@playwright/test'
import { expect } from './api-fixtures.ts'
import { feedPositions } from './fed-positions.ts'
import {
  belAirId,
  type Box,
  boxOf,
  centreOf,
  mapCanvas,
  markers,
  openTheBoardWithTheMap,
  riderDot,
  stopAwayFromTheRiderId,
  stopMarkers,
} from './map.ts'
import { riderPosition } from './place.ts'

export const metresPerDegreeOfLatitude = 111_195
export const seriesMetres = 200
export const stepMetres = 10
export const steps = seriesMetres / stepMetres
export const fairAccuracy = 150

export function north(metres: number, accuracy = 12) {
  return {
    latitude: riderPosition.latitude + metres / metresPerDegreeOfLatitude,
    longitude: riderPosition.longitude,
    accuracy,
  }
}

export async function holdTheClock(page: Page): Promise<void> {
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
}

export async function openFollowing(page: Page, accuracy = 12) {
  await feedPositions(page, { ...riderPosition, accuracy })
  const opened = await openTheBoardWithTheMap(page, { shown: true })
  await expect(stopMarkers(page, belAirId).first()).toBeVisible()

  return opened
}

export function lamp(page: Page) {
  return page.locator('.map-return .map-return-lamp')
}

export async function expectFree(page: Page): Promise<void> {
  await expect(page.locator('.map-return')).toBeVisible()
  await expect(lamp(page)).toHaveCount(0)
}

export async function offsetFromTheCentre(page: Page): Promise<{ x: number; y: number; canvas: Box }> {
  const canvas = await boxOf(mapCanvas(page))
  const dot = centreOf(await boxOf(riderDot(page)))
  const centre = centreOf(canvas)

  return { x: dot.x - centre.x, y: dot.y - centre.y, canvas }
}

export async function distanceFromTheCentre(page: Page): Promise<number> {
  const { x, y } = await offsetFromTheCentre(page)

  return Math.hypot(x, y)
}

export async function expectTheMiddleThird(page: Page, when: string): Promise<void> {
  const { x, y, canvas } = await offsetFromTheCentre(page)

  expect(Math.abs(x), when).toBeLessThanOrEqual(canvas.width / 6)
  expect(Math.abs(y), when).toBeLessThanOrEqual(canvas.height / 6)
}

export async function groundAt(page: Page): Promise<{ x: number; y: number }> {
  return centreOf(await boxOf(stopMarkers(page, stopAwayFromTheRiderId)))
}

export async function controlInTheMap(page: Page) {
  const control = await boxOf(page.locator('.map-return'))
  const canvas = await boxOf(mapCanvas(page))

  return {
    width: control.width,
    height: control.height,
    fromTheRight: Math.round(canvas.x + canvas.width - control.x),
    fromTheBottom: Math.round(canvas.y + canvas.height - control.y),
  }
}

export async function circleWidth(page: Page): Promise<number> {
  return (await boxOf(markers(page, 'rider').locator('.map-rider-accuracy'))).width
}
