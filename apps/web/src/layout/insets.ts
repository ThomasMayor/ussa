export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface InsetsReader {
  current: () => Insets
  onChange: (listener: (insets: Insets) => void) => () => void
  stop: () => void
}

export function insetsOver(
  box: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>,
  window: Window,
  insets: Insets,
): Insets {
  return {
    top: Math.max(0, insets.top - box.top),
    right: Math.max(0, box.right - (window.innerWidth - insets.right)),
    bottom: Math.max(0, box.bottom - (window.innerHeight - insets.bottom)),
    left: Math.max(0, insets.left - box.left),
  }
}

export function sameInsets(first: Insets, second: Partial<Insets>): boolean {
  return (
    first.top === second.top &&
    first.right === second.right &&
    first.bottom === second.bottom &&
    first.left === second.left
  )
}

// A custom property may read back as an unresolved env(): only the padding of a real element gives pixels.
export function createInsetsReader(window: Window): InsetsReader {
  const listeners = new Set<(insets: Insets) => void>()
  const probe = window.document.createElement('div')
  probe.className = 'insets-probe'
  probe.setAttribute('aria-hidden', 'true')
  window.document.body.append(probe)

  function read(): Insets {
    const style = window.getComputedStyle(probe)

    return {
      top: Number.parseFloat(style.paddingTop),
      right: Number.parseFloat(style.paddingRight),
      bottom: Number.parseFloat(style.paddingBottom),
      left: Number.parseFloat(style.paddingLeft),
    }
  }

  let insets = read()

  function onResize(): void {
    const next = read()
    if (sameInsets(insets, next)) {
      return
    }

    insets = next
    for (const listener of listeners) {
      listener(insets)
    }
  }

  window.addEventListener('resize', onResize)

  return {
    current: () => insets,
    onChange(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    stop() {
      window.removeEventListener('resize', onResize)
      listeners.clear()
      probe.remove()
    },
  }
}
