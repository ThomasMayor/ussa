import { type Mock, vi } from 'vitest'

export function watchScrollIntoView(): Mock<(options?: ScrollIntoViewOptions) => void> {
  const scrolled = vi.fn<(options?: ScrollIntoViewOptions) => void>()
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrolled })

  return scrolled
}

export function forgetScrollIntoView(): void {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => undefined })
}
