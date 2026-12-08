import type { Page } from '@playwright/test'
import { ComponentMark, componentMarkSelector } from '../src/ui/dom-marks.ts'
import { waitForFrames } from './announcements.ts'

const outsideTheCheck = `[inert], .visually-hidden, .insets-probe, ${componentMarkSelector(ComponentMark.MapCanvas)}`

export interface ScreenInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export async function setScreenInsets(page: Page, insets: ScreenInsets): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets })
  await waitForFrames(page)
}

export enum ScrolledTo {
  Start = 'Start',
  End = 'End',
}

export async function partsInTheInsets(page: Page, insets: ScreenInsets, scrolledTo: ScrolledTo): Promise<string[]> {
  return page.evaluate(
    ({ insets, toTheEnd, outside }) => {
      const free = {
        left: insets.left,
        top: insets.top,
        right: window.innerWidth - insets.right,
        bottom: window.innerHeight - insets.bottom,
      }
      const tolerance = 0.5
      for (const element of document.body.querySelectorAll('*')) {
        if (getComputedStyle(element).overflowY === 'auto') {
          element.scrollTop = toTheEnd ? element.scrollHeight : 0
        }
      }

      function boxWithoutClearBorders(element: Element): DOMRect {
        const { x, y, width, height } = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        const clear = 'rgba(0, 0, 0, 0)'
        const left = style.borderLeftColor === clear ? parseFloat(style.borderLeftWidth) : 0
        const right = style.borderRightColor === clear ? parseFloat(style.borderRightWidth) : 0

        return new DOMRect(x + left, y, width - left - right, height)
      }

      function outOfTheWay(element: Element): boolean {
        return element.closest(outside) !== null || getComputedStyle(element).visibility === 'hidden'
      }

      function clippedBox(
        element: Element,
        rect: DOMRect,
      ): { left: number; top: number; right: number; bottom: number } {
        const box = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
        for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
          if (getComputedStyle(ancestor).overflowY !== 'visible') {
            const limit = ancestor.getBoundingClientRect()
            box.top = Math.max(box.top, limit.top)
            box.bottom = Math.min(box.bottom, limit.bottom)
            box.left = Math.max(box.left, limit.left)
            box.right = Math.min(box.right, limit.right)
          }
        }

        return box
      }

      function problemOf(element: Element, rect: DOMRect, name: string): string[] {
        const box = clippedBox(element, rect)
        if (box.right - box.left <= tolerance || box.bottom - box.top <= tolerance) {
          return []
        }

        return [
          ...(box.left < free.left - tolerance ? [`${name} is under the left edge`] : []),
          ...(box.right > free.right + tolerance ? [`${name} is under the right edge`] : []),
          ...(box.top < free.top - tolerance ? [`${name} is under the top edge`] : []),
          ...(box.bottom > free.bottom + tolerance && !scrollsOn(element) ? [`${name} is under the bottom edge`] : []),
        ]
      }

      function scrollsOn(element: Element): boolean {
        for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
          if (
            ancestor.scrollHeight - ancestor.clientHeight - ancestor.scrollTop > 1 &&
            getComputedStyle(ancestor).overflowY === 'auto'
          ) {
            return true
          }
        }

        return false
      }

      return [...document.body.querySelectorAll('*')].flatMap((element) => {
        if (outOfTheWay(element)) {
          return []
        }

        const name = `${element.tagName.toLowerCase()}.${[...element.classList].join('.')} "${element.textContent.trim().slice(0, 30)}"`
        const control = element.matches('button, a, input')
          ? problemOf(element, boxWithoutClearBorders(element), name)
          : []
        const texts = [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
          .flatMap((node) => {
            const range = document.createRange()
            range.selectNodeContents(node)

            return [...range.getClientRects()].flatMap((rect) => problemOf(element, rect, `the text of ${name}`))
          })

        return [...control, ...texts]
      })
    },
    { insets, toTheEnd: scrolledTo === ScrolledTo.End, outside: outsideTheCheck },
  )
}

export async function spaceAfterTheScrolledEnd(page: Page): Promise<number | undefined> {
  return page.evaluate((outside) => {
    const scrollers = [...document.body.querySelectorAll('*')].filter(
      (element) =>
        getComputedStyle(element).overflowY === 'auto' &&
        element.closest(outside) === null &&
        element.scrollHeight > element.clientHeight + 1,
    )
    const outermost = scrollers.find(
      (scroller) => !scrollers.some((other) => other !== scroller && other.contains(scroller)),
    )
    if (outermost === undefined) {
      return undefined
    }

    outermost.scrollTop = outermost.scrollHeight
    const range = document.createRange()
    const ends = [...outermost.querySelectorAll('*')].flatMap((element) => {
      if (element.matches('button, a, input')) {
        return [element.getBoundingClientRect().bottom]
      }

      return [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
        .flatMap((node) => {
          range.selectNodeContents(node)

          return [...range.getClientRects()].map((rect) => rect.bottom)
        })
    })

    return outermost.getBoundingClientRect().bottom - Math.max(...ends)
  }, outsideTheCheck)
}
