import { act, cleanup, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UpdateMessage } from '../../src/app/update-message.tsx'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { ComponentMark, componentMarkSelector } from '../../src/ui/dom-marks.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { nextFrame } from '../support/frames.ts'

afterEach(cleanup)

function band(): Element | null {
  return document.querySelector(componentMarkSelector(ComponentMark.UpdateMessage))
}

function heard(): string {
  return screen.getByRole('status').textContent
}

function heardOnce(text: string): string {
  return `${text}\u00A0`
}

function reduceMotion(reduced: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)', media: query })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('004 the update message (T065, design evaluation rules 1 to 9, FR-015)', () => {
  it('is absent while no update runs', () => {
    renderAnnounced(<UpdateMessage shown={false} />)

    expect(band()).toBeNull()
  })

  it('shows its one sentence, found by its mark, hidden from screen readers and holding no control', () => {
    renderAnnounced(<UpdateMessage shown />)

    expect(band()?.textContent).toBe(t('update.message'))
    expect(band()?.getAttribute('aria-hidden')).toBe('true')
    expect(band()?.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0)
  })

  it('is announced once, politely, when it appears, and the focus does not move', async () => {
    const outside = document.createElement('button')
    document.body.append(outside)
    outside.focus()
    const { rerender } = renderAnnounced(<UpdateMessage shown={false} />)

    rerender(<UpdateMessage shown />)
    await nextFrame()
    rerender(<UpdateMessage shown />)
    await nextFrame()

    expect(heard()).toBe(heardOnce(announce(t('announce.updating'))))
    expect(document.activeElement).toBe(outside)
    outside.remove()
  })

  it('leaves with its motion, then is gone', async () => {
    reduceMotion(false)
    const { rerender } = renderAnnounced(<UpdateMessage shown />)

    rerender(<UpdateMessage shown={false} />)
    expect(band()?.classList.contains('update-message-leaving')).toBe(true)
    await act(() => {
      band()?.dispatchEvent(new Event('animationend', { bubbles: true }))
    })

    expect(band()).toBeNull()
  })

  it('under reduced motion, goes at once', () => {
    reduceMotion(true)
    const { rerender } = renderAnnounced(<UpdateMessage shown />)

    rerender(<UpdateMessage shown={false} />)

    expect(band()).toBeNull()
  })
})
