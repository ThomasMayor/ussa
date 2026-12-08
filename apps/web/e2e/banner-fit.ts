import type { Locator } from '@playwright/test'
import { isInside, type Rect } from './header.ts'

export interface BannerFit {
  textFound: boolean
  textRect: Rect
  bannerRect: Rect
  viewportWidth: number
  textHeight: number
  lineHeight: number
  textOverflowPixels: number
  textOverflowDownwardsPixels: number
  bannerOverflowPixels: { sideways: number; downwards: number }
}

const normalLineHeight = 1.2

export async function bannerFitOf(banner: Locator, text: string): Promise<BannerFit> {
  return banner.evaluate(
    (element, { text, normalLineHeight }) => {
      function rectOf(target: Element | Range) {
        const { left, top, right, bottom } = target.getBoundingClientRect()

        return { left, top, right, bottom }
      }

      const textElement =
        [element, ...element.querySelectorAll('*')]
          .filter((candidate) => candidate.textContent.trim() === text)
          .at(-1) ?? element
      const style = getComputedStyle(textElement)
      const lineHeight = parseFloat(style.lineHeight)
      const range = document.createRange()
      range.selectNodeContents(textElement)
      const textRect = textElement === element ? rectOf(range) : rectOf(textElement)

      return {
        textFound: textElement !== element || element.textContent.trim() === text,
        textRect,
        bannerRect: rectOf(element),
        viewportWidth: document.documentElement.clientWidth,
        textHeight: textRect.bottom - textRect.top,
        lineHeight: Number.isNaN(lineHeight) ? parseFloat(style.fontSize) * normalLineHeight : lineHeight,
        textOverflowPixels: textElement.scrollWidth - textElement.clientWidth,
        textOverflowDownwardsPixels:
          textElement !== element &&
          textElement.clientHeight > 0 &&
          getComputedStyle(textElement).overflowY !== 'visible'
            ? textElement.scrollHeight - textElement.clientHeight
            : 0,
        bannerOverflowPixels: {
          sideways: element.scrollWidth - element.clientWidth,
          downwards: element.scrollHeight - element.clientHeight,
        },
      }
    },
    { text, normalLineHeight },
  )
}

export function cutProblems(fit: BannerFit): string[] {
  return [
    ...(fit.textFound ? [] : ['the banner text is not in one element']),
    ...(isInside(fit.textRect, fit.bannerRect) ? [] : ['the banner text overflows the banner']),
    ...(fit.bannerRect.left >= 0 && fit.bannerRect.right <= fit.viewportWidth ? [] : ['the banner leaves the screen']),
    ...(fit.textOverflowPixels <= 0 ? [] : [`the banner text is cut by ${String(fit.textOverflowPixels)} px`]),
    ...(fit.textOverflowDownwardsPixels <= 0
      ? []
      : [`the banner text is cut at the bottom by ${String(fit.textOverflowDownwardsPixels)} px`]),
    ...(fit.bannerOverflowPixels.sideways <= 0
      ? []
      : [`the banner content is cut sideways by ${String(fit.bannerOverflowPixels.sideways)} px`]),
    ...(fit.bannerOverflowPixels.downwards <= 0
      ? []
      : [`the banner content is cut at the bottom by ${String(fit.bannerOverflowPixels.downwards)} px`]),
  ]
}
