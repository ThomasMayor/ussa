import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { departures, rows, serveFreshBoard, stopGroups } from './announcements.ts'
import { expect, fixtureGeneratedAt, type NearbyFixture, openActivated } from './api-fixtures.ts'

export interface TimesLayout {
  cells: number
  lines: number
  besideDestination: boolean
  withinRow: boolean
  freePixels: number
}

const rowGridSelector = ':scope > .way-out-row'
const timeCellsSelector = ':scope > .way-out-times > .time-group > *'
const rowMainSelector = ':scope > .way-out-main'
const narrowingStepPixels = 0.25
const widestNarrowingPixels = 64
const edgeTolerancePixels = 0.5

export function rowTo(page: Page, lineCode: string, destination: string): Locator {
  return rows(page)
    .filter({ has: page.locator('.line-code', { hasText: new RegExp(`^${lineCode}$`) }) })
    .filter({ has: page.locator('.way-out-destination', { hasText: new RegExp(`^${destination}$`) }) })
}

export function timeCells(row: Locator): Locator {
  return row.locator(rowGridSelector).locator(timeCellsSelector)
}

export function departureCells(row: Locator): Locator {
  return row.locator(':scope > .way-out-row > .way-out-times > .time-group > .departure-token')
}

export async function expectTheByLineView(page: Page): Promise<void> {
  await expect(
    page
      .getByRole('group', { name: t('board.view') })
      .getByRole('button', { name: t('board.view.byLine'), exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
}

export enum TimeCellKind {
  DepartedMark = 'departed-mark',
  Departure = 'departure-token',
  WalkGate = 'walk-gate',
}

const timeCellKinds = Object.values(TimeCellKind)

export async function cellKinds(row: Locator): Promise<string[]> {
  return timeCells(row).evaluateAll(
    (cells, kinds: readonly string[]): string[] =>
      cells.map((cell) => kinds.find((kind) => cell.classList.contains(kind)) ?? [...cell.classList].join(' ')),
    timeCellKinds,
  )
}

export async function timesLayoutOf(row: Locator): Promise<TimesLayout> {
  return row.locator(rowGridSelector).evaluate(
    (item, { cellsSelector, mainSelector, step, widest, tolerance }) => {
      const cells = [...item.querySelectorAll(cellsSelector)]
      const main = item.querySelector(mainSelector)

      function linesNow(): number {
        const boxes = cells.map((cell) => cell.getBoundingClientRect()).sort((first, second) => first.top - second.top)
        let lines = 0
        let lineBottom = Number.NEGATIVE_INFINITY
        for (const box of boxes) {
          if (box.top >= lineBottom) {
            lines += 1
            lineBottom = box.bottom
          } else {
            lineBottom = Math.max(lineBottom, box.bottom)
          }
        }

        return lines
      }

      function besideDestinationNow(): boolean {
        const first = cells[0]?.getBoundingClientRect()
        const mainBox = main?.getBoundingClientRect()
        if (first === undefined || mainBox === undefined) {
          return false
        }

        return first.top < mainBox.bottom && mainBox.top < first.bottom
      }

      function withinRowNow(): boolean {
        const style = getComputedStyle(item)
        const contentRight =
          item.getBoundingClientRect().right -
          Number.parseFloat(style.borderRightWidth) -
          Number.parseFloat(style.paddingRight)

        return cells.every((cell) => cell.getBoundingClientRect().right <= contentRight + tolerance)
      }

      function fitsNow(): boolean {
        return linesNow() === 1 && besideDestinationNow() && withinRowNow()
      }

      const atRest = {
        cells: cells.length,
        lines: linesNow(),
        besideDestination: besideDestinationNow(),
        withinRow: withinRowNow(),
      }
      if (!fitsNow()) {
        return { ...atRest, freePixels: 0 }
      }

      let fitting = 0
      let wrapping = widest
      while (wrapping - fitting > step) {
        const narrowing = (fitting + wrapping) / 2
        item.style.marginRight = `${String(narrowing)}px`
        if (fitsNow()) {
          fitting = narrowing
        } else {
          wrapping = narrowing
        }
      }

      item.style.marginRight = ''

      return { ...atRest, freePixels: fitting }
    },
    {
      cellsSelector: timeCellsSelector,
      mainSelector: rowMainSelector,
      step: narrowingStepPixels,
      widest: widestNarrowingPixels,
      tolerance: edgeTolerancePixels,
    },
  )
}

async function fullRowsShownUnder(board: Locator, rowSelector: string): Promise<number> {
  return board.evaluate(
    (element, [tolerance, rowSelector]) => {
      const scroller = element.closest('[data-testid="board-scroller"]')
      if (scroller === null) {
        return 0
      }

      const box = scroller.getBoundingClientRect()
      const visibleTop = Math.max(box.top, 0)
      const visibleBottom = Math.min(box.top + scroller.clientHeight, window.innerHeight)

      return [...element.querySelectorAll(rowSelector)].filter((row) => {
        const rect = row.getBoundingClientRect()

        return rect.top >= visibleTop - tolerance && rect.bottom <= visibleBottom
      }).length
    },
    [edgeTolerancePixels, rowSelector] as const,
  )
}

export async function fullRowsShown(page: Page): Promise<number> {
  return fullRowsShownUnder(departures(page), ':scope > li')
}

export async function fullByStopRowsShown(page: Page): Promise<number> {
  return fullRowsShownUnder(stopGroups(page), ':scope > section.stop-group > ul > li')
}

export async function openFreshBoardAt(
  page: Page,
  fixture: NearbyFixture,
  secondsAfterRecording: number,
): Promise<void> {
  await page.clock.install({ time: new Date((await fixtureGeneratedAt(fixture)) + secondsAfterRecording * 1000) })
  await serveFreshBoard(page, fixture)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

export async function otherStopsHitAreasOutsideTheirRow(page: Page): Promise<string[]> {
  return departures(page).evaluate((list, tolerance) => {
    const problems: string[] = []
    for (const toggle of list.querySelectorAll<HTMLElement>('.other-stops-toggle')) {
      const row = toggle.closest('li')
      const own = toggle.getBoundingClientRect()
      let top = own.top
      let bottom = own.bottom
      let left = own.left
      let right = own.right
      for (const pseudo of ['::before', '::after']) {
        const style = getComputedStyle(toggle, pseudo)
        const containing = getComputedStyle(toggle).position === 'static' ? toggle.offsetParent : toggle
        if (style.content === 'none' || style.position !== 'absolute' || containing === null) {
          continue
        }

        const block = containing.getBoundingClientRect()
        const pseudoTop = block.top + containing.clientTop + Number.parseFloat(style.top)
        const pseudoLeft = block.left + containing.clientLeft + Number.parseFloat(style.left)
        top = Math.min(top, pseudoTop)
        bottom = Math.max(bottom, pseudoTop + Number.parseFloat(style.height))
        left = Math.min(left, pseudoLeft)
        right = Math.max(right, pseudoLeft + Number.parseFloat(style.width))
      }

      const times = row?.querySelector(':scope > .way-out-row > .way-out-times')?.getBoundingClientRect()
      const overTimes =
        times !== undefined &&
        left < times.right - tolerance &&
        right > times.left + tolerance &&
        top < times.bottom - tolerance &&
        bottom > times.top + tolerance

      const rowBox = row?.getBoundingClientRect()
      if (rowBox === undefined || top < rowBox.top - tolerance || bottom > rowBox.bottom + tolerance || overTimes) {
        const name = `${row?.querySelector('.line-code')?.textContent ?? ''} ${row?.querySelector('.way-out-destination')?.textContent ?? ''}`
        problems.push(
          `${name}: hit area ${top.toFixed(1)}–${bottom.toFixed(1)} px, row ${rowBox?.top.toFixed(1) ?? '?'}–${rowBox?.bottom.toFixed(1) ?? '?'} px${overTimes ? ', over its times' : ''}`,
        )
      }
    }

    return problems
  }, edgeTolerancePixels)
}
