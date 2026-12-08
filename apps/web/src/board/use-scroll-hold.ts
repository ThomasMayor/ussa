import type { RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { createScrollHold, type KeptScroll, type ScrollHold } from './scroll-hold.ts'

export function useScrollHold(
  scrollerRef: RefObject<HTMLElement>,
  restored?: KeptScroll,
): RefObject<ScrollHold | undefined> {
  const restoredRef = useRef(restored)
  const holdRef = useRef<ScrollHold | undefined>(undefined)

  useLayoutEffect(() => {
    if (scrollerRef.current === null) {
      return
    }

    const hold = createScrollHold(scrollerRef.current, restoredRef.current)
    holdRef.current = hold

    if (typeof ResizeObserver !== 'function') {
      return
    }

    const resizes = new ResizeObserver(() => {
      hold.resized()
    })
    resizes.observe(scrollerRef.current)

    return () => {
      resizes.disconnect()
    }
  }, [scrollerRef])

  useLayoutEffect(() => {
    holdRef.current?.rendered()
  })

  return holdRef
}
