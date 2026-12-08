import { never } from '@nearby-departures/core'
import type { CDPSession, Locator, Page } from '@playwright/test'
import { edgeBandPixels } from '../src/board/row-swipe.ts'

export interface TouchPoint {
  x: number
  y: number
}

export enum SwipeStart {
  InsideTheRow = 'InsideTheRow',
  LeftEdgeBand = 'LeftEdgeBand',
  RightEdgeBand = 'RightEdgeBand',
}

export enum SwipeDirection {
  Left = 'Left',
  Right = 'Right',
}

export function signedPixels(direction: SwipeDirection, pixels: number): number {
  switch (direction) {
    case SwipeDirection.Left:
      return -pixels
    case SwipeDirection.Right:
      return pixels
    default:
      return never(direction)
  }
}

export interface RowSwipeOptions {
  dy?: number
  start?: SwipeStart
}

export interface HeldTouch {
  start: TouchPoint
  moveBy: (dx: number, dy?: number) => Promise<void>
  lift: () => Promise<void>
}

const moveSteps = 12
const insideTheEdgeBandsPixels = 16
const restBeforeLiftMilliseconds = 120

async function touchMoves(cdp: CDPSession, from: TouchPoint, to: TouchPoint): Promise<void> {
  for (let step = 1; step <= moveSteps; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: from.x + ((to.x - from.x) * step) / moveSteps, y: from.y + ((to.y - from.y) * step) / moveSteps },
      ],
    })
  }
}

export async function holdTouch(
  cdp: CDPSession,
  start: TouchPoint,
  { restsBeforeLift }: { restsBeforeLift: boolean } = { restsBeforeLift: false },
): Promise<HeldTouch> {
  let current = start
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })

  return {
    start,
    moveBy: async (dx, dy = 0) => {
      const target = { x: start.x + dx, y: start.y + dy }
      await touchMoves(cdp, current, target)
      current = target
    },
    lift: async () => {
      if (restsBeforeLift) {
        // A finger that rests before lifting starts no fling, so Chrome does not swallow the next tap.
        await new Promise((resolve) => setTimeout(resolve, restBeforeLiftMilliseconds))
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [current] })
      }

      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    },
  }
}

export async function swipeBetween(cdp: CDPSession, from: TouchPoint, to: TouchPoint): Promise<void> {
  const held = await holdTouch(cdp, from)
  await held.moveBy(to.x - from.x, to.y - from.y)
  await held.lift()
}

export async function swipe(cdp: CDPSession, x: number, fromY: number, toY: number): Promise<void> {
  await swipeBetween(cdp, { x, y: fromY }, { x, y: toY })
}

export async function pullDown(page: Page, list: Locator): Promise<void> {
  const box = await list.boundingBox()
  if (box === null) {
    throw new Error('The pulled list has no box')
  }

  const cdp = await page.context().newCDPSession(page)
  await swipe(cdp, box.x + box.width / 2, box.y + 40, box.y + 260)
}

function startXOf(start: SwipeStart, dx: number, row: { x: number; width: number }, viewportWidth: number): number {
  switch (start) {
    case SwipeStart.InsideTheRow:
      return dx >= 0
        ? Math.max(row.x, 0) + edgeBandPixels + insideTheEdgeBandsPixels
        : Math.min(row.x + row.width, viewportWidth) - edgeBandPixels - insideTheEdgeBandsPixels
    case SwipeStart.LeftEdgeBand:
      return edgeBandPixels / 2
    case SwipeStart.RightEdgeBand:
      return viewportWidth - edgeBandPixels / 2
    default:
      return never(start)
  }
}

export async function holdRow(
  page: Page,
  row: Locator,
  dx: number,
  start: SwipeStart = SwipeStart.InsideTheRow,
): Promise<HeldTouch> {
  const content = row.locator(':scope > .way-out-row')
  await content.scrollIntoViewIfNeeded()
  const box = await content.boundingBox()
  const viewportWidth = page.viewportSize()?.width
  if (box === null || viewportWidth === undefined) {
    throw new Error('The swiped row has no box')
  }

  const cdp = await page.context().newCDPSession(page)

  return holdTouch(
    cdp,
    { x: Math.round(startXOf(start, dx, box, viewportWidth)), y: Math.round(box.y + box.height / 2) },
    { restsBeforeLift: true },
  )
}

export async function swipeRow(page: Page, row: Locator, dx: number, options: RowSwipeOptions = {}): Promise<void> {
  const held = await holdRow(page, row, dx, options.start)
  await held.moveBy(dx, options.dy)
  await held.lift()
}
