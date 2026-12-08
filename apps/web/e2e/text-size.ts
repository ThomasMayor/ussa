import type { Page } from '@playwright/test'
import { waitForFrames } from './announcements.ts'
import { expect } from './api-fixtures.ts'

export const screenWidthPixels = 412
const browserDefaultFontPixels = 16

export async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.addStyleTag({ content: `html { font-size: ${String(percent)}%; }` })
}

export async function applyTextSize(page: Page, percent: number): Promise<void> {
  await setTextSize(page, percent)
  await waitForFrames(page)

  const rootFontPixels = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
  expect(rootFontPixels).toBeCloseTo((browserDefaultFontPixels * percent) / 100, 2)
  expect(page.viewportSize()?.width).toBe(screenWidthPixels)
}
