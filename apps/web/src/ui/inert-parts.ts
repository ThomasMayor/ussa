import { useLayoutEffect } from 'preact/hooks'

export function useInertParts(root: HTMLElement | null, partsOf: (root: HTMLElement) => readonly Element[]): void {
  useLayoutEffect(() => {
    if (root === null) {
      return undefined
    }

    const marked = new Set<Element>()
    const mark = () => {
      for (const part of partsOf(root)) {
        part.setAttribute('inert', '')
        marked.add(part)
      }
    }

    mark()
    const observer = new MutationObserver(mark)
    observer.observe(root, { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      for (const part of marked) {
        part.removeAttribute('inert')
      }
    }
  }, [root, partsOf])
}
