import type { ClientStore } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { listSettleMilliseconds } from '../src/map/map-room.ts'
import { mapMarkerAttribute, mapStopAttribute } from '../src/map/marker-kinds.ts'
import { ComponentMark, componentMarkSelector } from '../src/ui/dom-marks.ts'
import { rows } from './announcements.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard } from './api-fixtures.ts'
import { type MapRequests, serveMap } from './map-fixtures.ts'
import { storeOf } from './start.ts'
import { seedClientStore } from './store.ts'

export const mapRequestPattern =
  /maplibre-gl|\/src\/map\/map-(entry|body|view|rider-layer|stop-layer|camera|style|options|obstacle|markers)|\/src\/map\/(choose-point|marker-motion|marker-glide|follow-state)|map-glyphs|\/v1\/map/
export const belAirId = 'ch:1:sloid:87387'
export const stopAwayFromTheRiderId = 'ch:1:sloid:92794'
export const mapEntryPattern = /\/src\/map\/map-entry\.ts/

const pinchCentreShare = 0.36
export const scrollRoundingPixels = 0.5

export const mapTestTimeoutMilliseconds = 60_000

const mapDrawingTimeoutMilliseconds = 20_000

export async function letTheListSettle(page: Page): Promise<void> {
  await page.clock.fastForward(listSettleMilliseconds)
}

export function mapControl(page: Page): Locator {
  return page.locator(componentMarkSelector(ComponentMark.MapControl))
}

export function mapPanel(page: Page): Locator {
  return page.locator(componentMarkSelector(ComponentMark.MapPanel))
}

export function mapCanvas(page: Page): Locator {
  return page.locator(componentMarkSelector(ComponentMark.MapCanvas))
}

export function markers(page: Page, kind?: string): Locator {
  return page.locator(kind === undefined ? `[${mapMarkerAttribute}]` : `[${mapMarkerAttribute}="${kind}"]`)
}

export function stopMarkers(page: Page, stopId: string): Locator {
  return page.locator(`[${mapStopAttribute}="${stopId}"]`)
}

export function riderDot(page: Page): Locator {
  return markers(page, 'rider').locator('.map-rider-dot')
}

export async function drawnStopIds(page: Page): Promise<string[]> {
  const ids = await page
    .locator(`[${mapStopAttribute}]`)
    .evaluateAll(
      (elements, attribute) => elements.map((element) => element.getAttribute(attribute) ?? ''),
      mapStopAttribute,
    )

  return [...new Set(ids)].sort()
}

export async function expectTheMapDrawn(page: Page): Promise<void> {
  await expect(mapCanvas(page)).toBeVisible({ timeout: mapDrawingTimeoutMilliseconds })
  await expect(page.locator('.map-loading')).toHaveCount(0, { timeout: mapDrawingTimeoutMilliseconds })
}

export interface OpenedMap {
  requests: MapRequests
}

export async function openTheBoardWithTheMap(
  page: Page,
  {
    shown,
    store = {},
    awaitsTheDrawing = shown,
  }: { shown: boolean; store?: Partial<ClientStore>; awaitsTheDrawing?: boolean },
): Promise<OpenedMap> {
  await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
  const requests = await serveMap(page)
  await seedClientStore(page, { ...storeOf([]), ...store, mapShown: shown })
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()

  if (awaitsTheDrawing) {
    await expectTheMapDrawn(page)
  }

  return { requests }
}

export async function showTheMap(page: Page): Promise<void> {
  await mapControl(page).tap()
  await expectTheMapDrawn(page)
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error('The element has no box')
  }

  return box
}

interface ScrolledDownEnd {
  overflows: boolean
  children: number
  contentEnd: number
}

async function scrolledDownEndOf(body: Locator): Promise<ScrolledDownEnd> {
  return body.evaluate((element) => {
    const overflows = element.scrollHeight > element.clientHeight
    element.scrollTop = element.scrollHeight
    const bottoms = [...element.children].map((child) => child.getBoundingClientRect().bottom)

    return { overflows, children: bottoms.length, contentEnd: Math.max(...bottoms) }
  })
}

export async function expectTheEndAboveTheControl(page: Page, body: Locator): Promise<void> {
  const control = await boxOf(mapControl(page))
  const shown = await boxOf(body)
  const end = await scrolledDownEndOf(body)

  expect(shown.y + shown.height).toBeGreaterThanOrEqual(control.y + control.height)
  expect(end.overflows).toBe(true)
  expect(end.children).toBeGreaterThan(0)
  expect(end.contentEnd).toBeLessThanOrEqual(control.y + scrollRoundingPixels)
}

export function centreOf({ x, y, width, height }: Box): { x: number; y: number } {
  return { x: x + width / 2, y: y + height / 2 }
}

export function overlap(first: Box, second: Box): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  )
}

export async function tapAt(page: Page, locator: Locator): Promise<void> {
  const { x, y } = centreOf(await boxOf(locator))
  await page.touchscreen.tap(x, y)
}

export async function dragTheMap(page: Page, dx: number, dy: number): Promise<void> {
  const from = centreOf(await boxOf(mapCanvas(page)))
  const cdp = await page.context().newCDPSession(page)
  const steps = 10
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })

  for (let step = 1; step <= steps; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + (dx * step) / steps, y: from.y + (dy * step) / steps }],
    })
  }

  await new Promise((resolve) => setTimeout(resolve, 150))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

export async function pinchTheMap(page: Page, fromGap: number, toGap: number): Promise<void> {
  const canvas = await boxOf(mapCanvas(page))
  const centre = { x: canvas.x + canvas.width * pinchCentreShare, y: canvas.y + canvas.height / 2 }
  const cdp = await page.context().newCDPSession(page)
  const steps = 10
  const fingers = (gap: number) => [
    { x: centre.x - gap / 2, y: centre.y, id: 0 },
    { x: centre.x + gap / 2, y: centre.y, id: 1 },
  ]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(fromGap) })

  for (let step = 1; step <= steps; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: fingers(fromGap + ((toGap - fromGap) * step) / steps),
    })
  }

  await new Promise((resolve) => setTimeout(resolve, 150))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

export async function zoomOutBelowStreetLevel(page: Page, hint: Locator): Promise<void> {
  await expect(async () => {
    await pinchTheMap(page, 230, 40)
    await expect(hint).toBeVisible({ timeout: 2000 })
  }).toPass()
}

export async function timingMarks(page: Page): Promise<{ name: string; startTime: number }[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .filter(({ name }) => name.startsWith('nearby-departures:'))
      .map(({ name, startTime }) => ({ name, startTime })),
  )
}
