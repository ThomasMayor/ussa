import type { Page } from '@playwright/test'
import { ComponentMark, componentMarkSelector } from '../src/ui/dom-marks.ts'

const cutTolerancePixels = 1
const mapCanvasSelector = componentMarkSelector(ComponentMark.MapCanvas)

export async function cutTextProblems(page: Page): Promise<string[]> {
  return page.evaluate(
    ([tolerance, mapCanvas]) => {
      function nameOf(element: Element): string {
        const classes = [...element.classList].map((name) => `.${name}`).join('')
        const text = element.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)

        return `${element.tagName.toLowerCase()}${classes} "${text}"`
      }

      function isShown(element: Element): boolean {
        return (
          element.getClientRects().length > 0 &&
          element.closest('.visually-hidden') === null &&
          element.closest(mapCanvas) === null
        )
      }

      function clips(overflow: string): boolean {
        return overflow === 'hidden' || overflow === 'clip'
      }

      function scrolls(overflow: string): boolean {
        return overflow === 'auto' || overflow === 'scroll'
      }

      function ownTextRects(element: Element): DOMRect[] {
        return [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
          .flatMap((node) => {
            const range = document.createRange()
            range.selectNodeContents(node)

            return [...range.getClientRects()].filter((rect) => rect.width > 0)
          })
      }

      function clipProblems(element: Element, rects: readonly DOMRect[]): string[] {
        const problems: string[] = []
        for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
          const style = getComputedStyle(ancestor)
          const clipsSideways = clips(style.overflowX)
          const clipsDownwards = clips(style.overflowY)
          if (!clipsSideways && !clipsDownwards) {
            continue
          }

          const box = ancestor.getBoundingClientRect()
          const left = box.left + ancestor.clientLeft
          const top = box.top + ancestor.clientTop
          const right = left + ancestor.clientWidth
          const bottom = top + ancestor.clientHeight
          const sideways = Math.max(0, ...rects.map((rect) => Math.max(left - rect.left, rect.right - right)))
          const downwards = Math.max(0, ...rects.map((rect) => Math.max(top - rect.top, rect.bottom - bottom)))

          if (clipsSideways && sideways > tolerance) {
            problems.push(`${nameOf(element)} is cut sideways by ${sideways.toFixed(1)} px by ${nameOf(ancestor)}`)
          }

          if (clipsDownwards && downwards > tolerance) {
            problems.push(`${nameOf(element)} is cut vertically by ${downwards.toFixed(1)} px by ${nameOf(ancestor)}`)
          }
        }

        return problems
      }

      const problems: string[] = []
      const page = document.documentElement
      const pageSideways = page.scrollWidth - page.clientWidth
      if (pageSideways > tolerance) {
        problems.push(`the page scrolls sideways by ${String(pageSideways)} px`)
      }

      for (const element of document.body.querySelectorAll('*')) {
        if (!isShown(element)) {
          continue
        }

        const style = getComputedStyle(element)
        const sideways = element.scrollWidth - element.clientWidth
        if (scrolls(style.overflowX) && sideways > tolerance) {
          problems.push(`${nameOf(element)} scrolls sideways by ${String(sideways)} px`)
        }

        const rects = ownTextRects(element)
        if (rects.length === 0) {
          continue
        }

        if (element.clientWidth > 0 && sideways > tolerance) {
          problems.push(`${nameOf(element)} overflows its box sideways by ${String(sideways)} px`)
        }

        const downwards = element.scrollHeight - element.clientHeight
        if (clips(style.overflowY) && element.clientHeight > 0 && downwards > tolerance) {
          problems.push(`${nameOf(element)} is cut at its own bottom by ${String(downwards)} px`)
        }

        problems.push(...clipProblems(element, rects))
      }

      return problems
    },
    [cutTolerancePixels, mapCanvasSelector] as const,
  )
}
