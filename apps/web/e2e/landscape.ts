import type { Locator, Page } from '@playwright/test'
import { rowKeyAttribute, rowKeySelector } from '../src/board/row-key.ts'

export interface ScreenSize {
  width: number
  height: number
}

export const phoneInPortrait: ScreenSize = { width: 412, height: 915 }
export const phoneInLandscape: ScreenSize = { width: 915, height: 412 }
export const tabletInPortrait: ScreenSize = { width: 768, height: 1024 }
export const tabletInLandscape: ScreenSize = { width: 1024, height: 768 }
export const wideWindow: ScreenSize = { width: 1440, height: 900 }

const roundingPixels = 1

export function departuresScroller(page: Page): Locator {
  return page.locator('.board-scroller')
}

export interface ShownRow {
  key: string
  top: number
  bottom: number
  left: number
  right: number
}

export async function shownRows(page: Page): Promise<ShownRow[]> {
  return departuresScroller(page).evaluate(
    (scroller, { selector, attribute, rounding }) => {
      const view = scroller.getBoundingClientRect()

      return [...scroller.querySelectorAll(selector)]
        .map((row) => {
          const { top, bottom, left, right } = row.getBoundingClientRect()

          return { key: row.getAttribute(attribute) ?? '', top: top - view.top, bottom: bottom - view.top, left, right }
        })
        .filter(({ top, bottom }) => bottom >= rounding && top <= view.height - rounding)
    },
    { selector: rowKeySelector, attribute: rowKeyAttribute, rounding: roundingPixels },
  )
}

export async function wholeRowsShown(page: Page): Promise<number> {
  const height = await departuresScroller(page).evaluate((scroller) => scroller.clientHeight)

  return (await shownRows(page)).filter(
    ({ top, bottom }) => top >= -roundingPixels && bottom <= height + roundingPixels,
  ).length
}

export function columnsOf(rows: readonly ShownRow[]): number {
  return new Set(rows.map(({ left }) => Math.round(left))).size
}
