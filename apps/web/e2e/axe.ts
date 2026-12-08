import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { z } from 'zod'
import { withoutNewMotion } from './animations.ts'
import { expect } from './api-fixtures.ts'

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const scrollerSelector = '.board-scroller, .help-body, .about-body, .screen-body, .state-message'

async function wholeBoardHeight(page: Page): Promise<number | undefined> {
  return page.evaluate((selector) => {
    const scroller = document.querySelector(selector)
    if (!(scroller instanceof HTMLElement)) {
      return undefined
    }

    const lastBottom = Math.max(
      ...[...scroller.querySelectorAll('*')].map((element) => element.getBoundingClientRect().bottom),
      scroller.getBoundingClientRect().top + scroller.scrollHeight,
    )

    return Math.ceil(lastBottom)
  }, scrollerSelector)
}

type AxeResults = Awaited<ReturnType<AxeBuilder['analyze']>>

const analysesWhileTheBoardGrows = 3
const growthsBeforeAnalysing = 12
const layoutSettleMilliseconds = 100

async function growToTheWholeBoard(page: Page, viewport: { width: number; height: number }): Promise<void> {
  let height = viewport.height

  for (let growth = 0; growth < growthsBeforeAnalysing; growth += 1) {
    const boardHeight = await wholeBoardHeight(page)
    if (boardHeight === undefined || boardHeight <= height) {
      return
    }

    height = boardHeight
    await page.setViewportSize({ width: viewport.width, height })
    await new Promise((resolve) => setTimeout(resolve, layoutSettleMilliseconds))
  }
}

async function analyseWholeBoard(page: Page, viewport: { width: number; height: number } | null): Promise<AxeResults> {
  let results: AxeResults | undefined

  if (viewport !== null) {
    await growToTheWholeBoard(page, viewport)
  }

  for (let analysis = 1; analysis <= analysesWhileTheBoardGrows; analysis += 1) {
    const boardHeight = await wholeBoardHeight(page)
    if (viewport !== null && boardHeight !== undefined && boardHeight > viewport.height) {
      await page.setViewportSize({ width: viewport.width, height: boardHeight })
      await new Promise((resolve) => setTimeout(resolve, layoutSettleMilliseconds))
    }

    results = await withoutNewMotion(page, () => new AxeBuilder({ page }).withTags(wcagTags).analyze())

    const heightAfter = await wholeBoardHeight(page)
    if (heightAfter === boardHeight) {
      return results
    }
  }

  if (results === undefined) {
    throw new Error('No axe analysis ran')
  }

  return results
}

type IncompleteNode = AxeResults['incomplete'][number]['nodes'][number]

const messageKeySchema = z.object({ messageKey: z.string() })

function selectorOf(target: readonly unknown[]): string {
  return target.map(String).join(' ')
}

export async function expectNoViolations(page: Page): Promise<void> {
  const viewport = page.viewportSize()
  const results = await analyseWholeBoard(page, viewport)
  const undecided = results.incomplete.filter(({ id }) => id === 'color-contrast')
  if (viewport !== null) {
    await page.setViewportSize(viewport)
  }

  const describe = ({ id, nodes }: { id: string; nodes: { target: unknown[] }[] }) =>
    `${id}: ${nodes.map(({ target }) => target.join(' ')).join(' | ')}`
  const describeUndecided = ({ id, nodes }: { id: string; nodes: IncompleteNode[] }) =>
    `${id}: ${nodes
      .map(
        (node) =>
          `${selectorOf(node.target)} (${node.any.map(({ data }) => messageKeySchema.safeParse(data).data?.messageKey ?? 'no key').join(', ')})`,
      )
      .join(' | ')}`
  expect(results.violations.map(describe)).toEqual([])
  expect(undecided.map(describeUndecided)).toEqual([])
}
