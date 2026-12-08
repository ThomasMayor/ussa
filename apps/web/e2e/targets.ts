import type { Page } from '@playwright/test'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'
import { withoutNewMotion } from './animations.ts'

const minimumTargetPixels = 48
const otherStopsMinimumPixels = 24
const otherStopsSelector = '.other-stops-toggle'
const rowOpenerSelector = focusMarkSelector(FocusMark.Row)
const openingRowSelector = '.way-out-row-opens'
const hitTestSnapping = 1
const everyTargetSelector = 'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])'

interface Measure {
  minimum: number
  otherStopsMinimum: number
  otherStopsSelector: string
  rowOpenerSelector: string
  openingRowSelector: string
  snapping: number
  selector: string
  scrollsIntoView: boolean
}

function measuredTargetsSmallerThanMinimum(page: Page, selector: string, scrollsIntoView: boolean): Promise<string[]> {
  const measure: Measure = {
    minimum: minimumTargetPixels,
    otherStopsMinimum: otherStopsMinimumPixels,
    otherStopsSelector,
    rowOpenerSelector,
    openingRowSelector,
    snapping: hitTestSnapping,
    selector,
    scrollsIntoView,
  }

  return page.evaluate(
    async ({
      minimum,
      otherStopsMinimum,
      otherStopsSelector,
      rowOpenerSelector,
      openingRowSelector,
      snapping,
      selector,
      scrollsIntoView,
    }) => {
      const targets = [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => {
        const rect = element.getBoundingClientRect()

        return rect.width > 0 && rect.height > 0 && element.closest('[aria-hidden="true"], [inert]') === null
      })
      function hitAreaOf(target: HTMLElement): { left: number; top: number; width: number; height: number } {
        const own = target.getBoundingClientRect()
        const boxes = [{ left: own.left, top: own.top, right: own.right, bottom: own.bottom }]
        for (const pseudo of ['::before', '::after']) {
          const style = getComputedStyle(target, pseudo)
          const containing = getComputedStyle(target).position === 'static' ? target.offsetParent : target
          if (style.content === 'none' || style.position !== 'absolute' || !(containing instanceof HTMLElement)) {
            continue
          }

          const block = containing.getBoundingClientRect()
          const shift = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform)
          const left = block.left + containing.clientLeft + parseFloat(style.left) + shift.e
          const top = block.top + containing.clientTop + parseFloat(style.top) + shift.f
          boxes.push({ left, top, right: left + parseFloat(style.width), bottom: top + parseFloat(style.height) })
        }

        const left = Math.min(...boxes.map((box) => box.left))
        const top = Math.min(...boxes.map((box) => box.top))

        return {
          left,
          top,
          width: Math.max(...boxes.map((box) => box.right)) - left,
          height: Math.max(...boxes.map((box) => box.bottom)) - top,
        }
      }

      const failures: string[] = []
      for (const target of targets) {
        if (scrollsIntoView) {
          target.scrollIntoView({ block: 'center', inline: 'center' })
          await new Promise((resolve) => requestAnimationFrame(resolve))
        }

        const openingRow = target.matches(rowOpenerSelector) ? target.closest(openingRowSelector) : null

        if (openingRow !== null) {
          const row = openingRow.getBoundingClientRect()

          if (row.width < minimum || row.height < minimum) {
            failures.push(
              `row of ${target.getAttribute('aria-label') ?? ''} ${String(Math.round(row.width))}×${String(Math.round(row.height))}`,
            )
          }

          continue
        }

        const rect = hitAreaOf(target)
        const centreX = rect.left + rect.width / 2
        const centreY = rect.top + rect.height / 2
        const half = (target.matches(otherStopsSelector) ? otherStopsMinimum : minimum) / 2 - snapping
        const offsets = [-half, -half / 2, 0, half / 2, half]
        const probes = [
          ...offsets.map((offset) => [centreX + offset, centreY] as const),
          ...offsets.map((offset) => [centreX, centreY + offset] as const),
        ]
        const misses = probes.flatMap(([x, y]) => {
          const hit = document.elementFromPoint(x, y)
          const inside = hit !== null && (target.contains(hit) || hit.closest('label')?.contains(target) === true)

          return inside
            ? []
            : [
                `${String(Math.round(x - centreX))},${String(Math.round(y - centreY))} hits ${hit?.className.toString() ?? 'nothing'}`,
              ]
        })
        const covered = misses.length === 0

        if (!covered) {
          const name = target.getAttribute('aria-label') ?? target.textContent.trim()
          failures.push(
            `${target.tagName.toLowerCase()} "${name}" ${String(Math.round(rect.width))}×${String(Math.round(rect.height))}: ${misses.join('; ')}`,
          )
        }
      }

      return failures
    },
    measure,
  )
}

export async function targetsSmallerThanMinimum(page: Page): Promise<string[]> {
  return withoutNewMotion(page, () => measuredTargetsSmallerThanMinimum(page, everyTargetSelector, true))
}

export async function targetsSmallerThanMinimumWhereTheyStand(page: Page, selector: string): Promise<string[]> {
  return withoutNewMotion(page, () => measuredTargetsSmallerThanMinimum(page, selector, false))
}
