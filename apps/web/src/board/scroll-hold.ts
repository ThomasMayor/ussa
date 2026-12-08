import type { ScreenSize } from '../layout/layout.ts'
import { anchorOf, type RowBox, type ScrollAnchor, scrollShiftOf } from '../layout/scroll-anchor.ts'
import { rowKeyAttribute, rowKeySelector } from './row-key.ts'

export interface KeptScroll {
  scrollTop: number
  width: number
  anchor?: ScrollAnchor | undefined
}

export interface ScrollHold {
  resized: () => void
  rendered: () => void
  scrolled: () => void
  kept: () => KeptScroll
  forget: () => void
}

interface AppliedScroll {
  top: number
  reached: boolean
}

const scrollRoundingPixels = 1

function rowsOf(scroller: HTMLElement): RowBox[] {
  const top = scroller.getBoundingClientRect().top

  return [...scroller.querySelectorAll(rowKeySelector)].map((row) => {
    const box = row.getBoundingClientRect()

    return { key: row.getAttribute(rowKeyAttribute) ?? '', top: box.top - top, height: box.height }
  })
}

function sizeOf({ clientWidth: width, clientHeight: height }: HTMLElement): ScreenSize {
  return { width, height }
}

function isSameSize(one: ScreenSize, other: ScreenSize): boolean {
  return one.width === other.width && one.height === other.height
}

export function createScrollHold(scroller: HTMLElement, restored?: KeptScroll): ScrollHold {
  let anchor: ScrollAnchor | undefined
  let applied: AppliedScroll | undefined
  let size = sizeOf(scroller)
  let toRestore = restored

  function read(): void {
    applied = undefined
    anchor = scroller.scrollTop <= 0 ? undefined : anchorOf(rowsOf(scroller))
  }

  function hasTheSamePlace({ key, index }: ScrollAnchor, rows: readonly RowBox[]): boolean {
    return rows[index]?.key === key
  }

  function apply(): void {
    if (anchor === undefined) {
      return
    }

    const { key } = anchor
    const rows = rowsOf(scroller)
    const shift = scrollShiftOf(anchor, rows)

    if (shift === undefined) {
      read()
      return
    }

    const wantedTop = scroller.scrollTop + shift
    scroller.scrollTop = wantedTop
    applied = { top: scroller.scrollTop, reached: Math.abs(scroller.scrollTop - wantedTop) < scrollRoundingPixels }
    anchor = { ...anchor, index: rows.findIndex((row) => row.key === key) }
  }

  function settle(): void {
    if (applied === undefined || anchor === undefined || !hasTheSamePlace(anchor, rowsOf(scroller))) {
      read()
    }
  }

  function restore(kept: KeptScroll): void {
    scroller.scrollTop = kept.scrollTop
    anchor = kept.anchor

    if (kept.width === size.width) {
      applied = { top: scroller.scrollTop, reached: true }
    } else {
      apply()
    }
  }

  if (toRestore !== undefined) {
    restore(toRestore)
  }

  return {
    resized() {
      const before = size
      const kept = toRestore
      size = sizeOf(scroller)
      toRestore = undefined

      if (isSameSize(before, size)) {
        return
      }

      if (kept !== undefined) {
        restore(kept)
      } else if (before.width !== size.width) {
        apply()
      } else if (applied?.reached === false && anchor !== undefined && hasTheSamePlace(anchor, rowsOf(scroller))) {
        apply()
      } else {
        settle()
      }
    },
    rendered() {
      if (isSameSize(size, sizeOf(scroller))) {
        settle()
      }
    },
    scrolled() {
      const isOwnScroll = applied !== undefined && Math.abs(scroller.scrollTop - applied.top) < scrollRoundingPixels

      if (isSameSize(size, sizeOf(scroller)) && !isOwnScroll) {
        read()
      }
    },
    kept: () => ({ scrollTop: scroller.scrollTop, width: size.width, ...(anchor === undefined ? {} : { anchor }) }),
    forget() {
      anchor = undefined
      applied = undefined
      toRestore = undefined
    },
  }
}
