import type { Page } from '@playwright/test'
import { reducedMotionQuery } from '../src/board/motion.ts'

async function settleFiniteAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((animation) => Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)))

    await Promise.all(finite.map((animation) => animation.finished))
  })
}

export async function withoutNewMotion<Result>(page: Page, measure: () => Promise<Result>): Promise<Result> {
  const reduced = await page.evaluate((query) => window.matchMedia(query).matches, reducedMotionQuery)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  try {
    await settleFiniteAnimations(page)

    return await measure()
  } finally {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
  }
}
