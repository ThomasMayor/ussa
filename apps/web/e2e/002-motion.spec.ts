import type { Page } from '@playwright/test'
import { z } from 'zod'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { rows, waitForFrames } from './announcements.ts'
import { holdRow, swipeRow } from './gestures.ts'
import { menuControl, menuPanel, openTheMenu } from './header.ts'
import { helpChapterTitles, helpChapterToggle, openHelpChapter, openHelpFromTheMenu } from './help-about.ts'
import {
  beforeThePoint,
  byLineRowsOfLine,
  holdRowPastThePoint,
  pastThePoint,
  rowOffsetOf,
  swipeChip,
  swipeUnderlay,
} from './hide-lines.ts'
import { createdCount, Motion, recordCreatedAnimations } from './motion.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'

interface MenuMotion {
  barTransitions: string[]
  panelAnimation: string
  runningInTheMenu: number
}

async function menuMotionOf(page: Page): Promise<MenuMotion> {
  return page.evaluate((menuControl) => {
    const control = document.querySelector(menuControl)
    const panel = document.getElementById(control?.getAttribute('aria-controls') ?? '')
    const bars = control === null ? [] : [...control.querySelectorAll('.menu-bar')]
    const longest = (durations: string) => Math.max(...durations.split(',').map((duration) => parseFloat(duration)))
    const barTransitions = bars.map((bar) => {
      const style = getComputedStyle(bar)

      return longest(style.transitionDuration) > 0 ? style.transitionProperty : 'none'
    })
    const panelStyle = panel === null ? undefined : getComputedStyle(panel)
    const panelAnimation =
      panelStyle === undefined || longest(panelStyle.animationDuration) === 0 ? 'none' : panelStyle.animationName
    const runningInTheMenu = document.getAnimations().filter((animation) => {
      const effect = animation.effect
      const target = effect instanceof KeyframeEffect ? effect.target : null

      return target !== null && (control?.contains(target) === true || panel?.contains(target) === true)
    }).length

    return { barTransitions, panelAnimation, runningInTheMenu }
  }, focusMarkSelector(FocusMark.Menu))
}

async function openTheBoard(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

test.describe('002 motion of the menu (FR-035, 001 decision 27: every motion stops under reduced motion)', () => {
  test('without reduced motion, the menu bars turn into a cross through a transition and the panel slides in', async ({
    page,
  }) => {
    await openTheBoard(page)
    await openTheMenu(page)

    const motion = await menuMotionOf(page)
    expect(motion.barTransitions).toHaveLength(3)
    expect(motion.barTransitions.every((property) => property !== 'none')).toBe(true)
    expect(motion.panelAnimation).not.toBe('none')
  })

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('the menu bars take no transition and the panel no animation, opening and closing', async ({ page }) => {
      await openTheBoard(page)
      expect(await menuMotionOf(page)).toEqual({
        barTransitions: ['none', 'none', 'none'],
        panelAnimation: 'none',
        runningInTheMenu: 0,
      })

      await openTheMenu(page)
      expect(await menuMotionOf(page)).toEqual({
        barTransitions: ['none', 'none', 'none'],
        panelAnimation: 'none',
        runningInTheMenu: 0,
      })

      await menuControl(page).tap()
      await expect(menuPanel(page)).toHaveCount(0)
      await waitForFrames(page)
      expect(await menuMotionOf(page)).toEqual({
        barTransitions: ['none', 'none', 'none'],
        panelAnimation: 'none',
        runningInTheMenu: 0,
      })
    })
  })
})

async function openBelAirRecordingTheMotion(page: Page): Promise<void> {
  await recordCreatedAnimations(page)
  await openTheBoard(page)
  await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
}

async function swipeMotionsOf(page: Page): Promise<{ swipeBacks: number; slideOuts: number }> {
  return {
    swipeBacks: await createdCount(page, Motion.SwipeBack),
    slideOuts: await createdCount(page, Motion.SlideOut),
  }
}

test.describe('002 motion of the row swipe (AS-6.6, FR-022, 001 FR-035)', () => {
  test('without reduced motion, a row released before the point snaps back, and one released past it slides out before its line hides', async ({
    page,
  }) => {
    await openBelAirRecordingTheMotion(page)
    const swiped = byLineRowsOfLine(page, '14').first()

    await swipeRow(page, swiped, -(await beforeThePoint(swiped)))
    await expect.poll(() => swipeMotionsOf(page)).toEqual({ swipeBacks: 1, slideOuts: 0 })
    await expect.poll(() => rowOffsetOf(swiped)).toBe(0)
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)

    await swipeRow(page, swiped, -(await pastThePoint(swiped)))
    await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
    expect(await swipeMotionsOf(page)).toEqual({ swipeBacks: 1, slideOuts: 1 })
  })

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('AS-6.6 nothing moves while the finger follows; past the point the chip shows at once above the row; the release hides the line with no slide-out', async ({
      page,
    }) => {
      await openBelAirRecordingTheMotion(page)
      const swiped = byLineRowsOfLine(page, '14').first()
      const short = await beforeThePoint(swiped)

      const held = await holdRow(page, swiped, -short)
      await held.moveBy(-short)
      await waitForFrames(page)
      expect(await rowOffsetOf(swiped)).toBe(0)
      await expect(swipeUnderlay(swiped)).toHaveCount(0)
      await expect(swipeChip(swiped)).toHaveCount(0)

      await held.moveBy(-(await pastThePoint(swiped)))
      await expect(swipeChip(swiped)).toHaveText(t('board.swipe.release', { line: '14' }))
      await expect(swipeChip(swiped).locator('svg')).toBeVisible()
      expect(await rowOffsetOf(swiped)).toBe(0)
      await expect(swipeUnderlay(swiped)).toHaveCount(0)
      await held.lift()

      await expect(byLineRowsOfLine(page, '14')).toHaveCount(0)
      expect(await swipeMotionsOf(page)).toEqual({ swipeBacks: 0, slideOuts: 0 })
    })

    test('AS-6.6 a row released before the point stays in place with no snap-back motion and nothing hidden', async ({
      page,
    }) => {
      await openBelAirRecordingTheMotion(page)
      const rowCount = await rows(page).count()
      const swiped = byLineRowsOfLine(page, '14').first()

      await swipeRow(page, swiped, -(await beforeThePoint(swiped)))

      await waitForFrames(page)
      expect(await rowOffsetOf(swiped)).toBe(0)
      await expect(swipeChip(swiped)).toHaveCount(0)
      await expect(rows(page)).toHaveCount(rowCount)
      expect(await swipeMotionsOf(page)).toEqual({ swipeBacks: 0, slideOuts: 0 })
    })

    test('AS-6.6 a held row that crosses the point and comes back before the release hides nothing', async ({
      page,
    }) => {
      await openBelAirRecordingTheMotion(page)
      const swiped = byLineRowsOfLine(page, '14').first()

      const held = await holdRowPastThePoint(page, swiped)
      await expect(swipeChip(swiped)).toBeVisible()
      await held.moveBy(-(await beforeThePoint(swiped)))
      await expect(swipeChip(swiped)).toHaveCount(0)
      await held.lift()

      await waitForFrames(page)
      await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
      expect(await swipeMotionsOf(page)).toEqual({ swipeBacks: 0, slideOuts: 0 })
    })
  })
})

interface HelpMotion {
  running: number
  moving: string[]
}

async function helpMotionOf(page: Page): Promise<HelpMotion> {
  return page.evaluate(() => {
    const body = document.querySelector('main.help-screen .help-body')
    const elements = body === null ? [] : [body, ...body.querySelectorAll('*')]
    const longest = (durations: string) => Math.max(...durations.split(',').map((duration) => parseFloat(duration)))
    const moving = elements.flatMap((element) => {
      const style = getComputedStyle(element)
      const name = `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`
      const transition = longest(style.transitionDuration) > 0 ? [`${name} transition ${style.transitionProperty}`] : []
      const animation =
        style.animationName !== 'none' && longest(style.animationDuration) > 0
          ? [`${name} animation ${style.animationName}`]
          : []

      return [...transition, ...animation]
    })
    const running = document.getAnimations().filter((animation) => {
      const effect = animation.effect
      const target = effect instanceof KeyframeEffect ? effect.target : null

      return target !== null && body?.contains(target) === true
    }).length

    return { running, moving }
  })
}

const createdListSchema = z.array(z.unknown())

async function createdAnimationTotal(page: Page): Promise<number> {
  return createdListSchema.parse(await page.evaluate((): unknown => Reflect.get(window, 'createdAnimations'))).length
}

test.describe('002 motion of Aide (FR-035, design decision 13: a chapter opens at once)', () => {
  test('without reduced motion, opening each chapter in turn, its examples included, and closing the last starts no animation and takes no transition', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openTheBoard(page)
    await openHelpFromTheMenu(page)
    const createdBefore = await createdAnimationTotal(page)
    expect(await helpMotionOf(page)).toEqual({ running: 0, moving: [] })

    for (const title of helpChapterTitles) {
      await openHelpChapter(page, title)
      await waitForFrames(page)

      expect({ title, ...(await helpMotionOf(page)) }).toEqual({ title, running: 0, moving: [] })
    }

    const lastTitle = helpChapterTitles.at(-1) ?? ''
    await helpChapterToggle(page, lastTitle).tap()
    await expect(helpChapterToggle(page, lastTitle)).toHaveAttribute('aria-expanded', 'false')
    await waitForFrames(page)
    expect(await helpMotionOf(page)).toEqual({ running: 0, moving: [] })
    expect(await createdAnimationTotal(page)).toBe(createdBefore)
  })
})
