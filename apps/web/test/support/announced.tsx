import { render } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { AnnouncerProvider } from '../../src/app/announcer.tsx'

export interface Announced {
  rerender: (next: ComponentChildren) => void
  unmount: () => void
}

export function renderAnnounced(ui: ComponentChildren): Announced {
  const result = render(<AnnouncerProvider>{ui}</AnnouncerProvider>)

  return {
    rerender: (next) => {
      result.rerender(<AnnouncerProvider>{next}</AnnouncerProvider>)
    },
    unmount: () => {
      result.unmount()
    },
  }
}
