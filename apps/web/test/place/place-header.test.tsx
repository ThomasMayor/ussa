import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { PlaceBand } from '../../src/place/place-header.tsx'
import { ComponentMark, componentMarkSelector, FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'
import { cssRuleOf } from '../support/css-rules.ts'

const stylesheets = import.meta.glob<string>('../../src/styles/place.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const longName = 'Chez les grands-parents à Carouge, côté parc'

afterEach(() => {
  cleanup()
})

describe('the band of a place in use (T066, FR-010, AS-2.2, AS-2.3, design evaluation rules 19 and 20)', () => {
  it('names the place in a heading that a screen reader hears as a place, and says the departures are not around the rider', () => {
    render(<PlaceBand name="Près de l'arrêt Bel-Air" onBackToPosition={vi.fn()} />)
    const heading = screen.getByRole('heading', { level: 1 })

    expect(heading.textContent).toBe("Lieu\u00A0: Près de l'arrêt Bel-Air")
    expect(heading.querySelector('.visually-hidden')?.textContent).toBe(t('place.label'))
    expect(screen.getByText('pas de vous').tagName).toBe('STRONG')
    expect(document.querySelector('.place-band-around')?.textContent).toBe('autour de ce lieu, pas de vous')
  })

  it('lets the name take the focus without a ring, for the moment a place is chosen', () => {
    render(<PlaceBand name="Maison" onBackToPosition={vi.fn()} />)
    const heading = document.querySelector<HTMLElement>(focusMarkSelector(FocusMark.PlaceName))

    expect(heading?.tabIndex).toBe(-1)
    expect(cssRuleOf(stylesheets, '.place-band-name')).toMatch(/outline:\s*none/)
  })

  it('shows a 40-character name whole: it wraps, it is never cut', () => {
    render(<PlaceBand name={longName} onBackToPosition={vi.fn()} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(longName)
    expect(cssRuleOf(stylesheets, '.place-band-name')).toMatch(/overflow-wrap:\s*anywhere/)
    expect(cssRuleOf(stylesheets, '.place-band-name')).not.toMatch(/ellipsis|nowrap|overflow:\s*hidden/)
    expect(cssRuleOf(stylesheets, '.place-band')).toMatch(/flex-wrap:\s*wrap/)
  })

  it('goes back to the position of the rider on « Ma position », reachable by keyboard and screen reader', () => {
    const onBackToPosition = vi.fn()
    render(<PlaceBand name="Maison" onBackToPosition={onBackToPosition} />)
    const back = screen.getByRole('button', { name: 'Ma position' })

    fireEvent.click(back)

    expect(onBackToPosition).toHaveBeenCalledTimes(1)
    expect(back.tabIndex).toBe(0)
    expect(back.getAttribute('aria-hidden')).toBeNull()
  })

  it('offers to save an unsaved place, and not a place that has no save to offer', () => {
    const onSave = vi.fn()
    const { rerender } = render(<PlaceBand name="Lieu choisi" onBackToPosition={vi.fn()} onSave={onSave} />)

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer ce lieu dans les favoris' }))
    expect(onSave).toHaveBeenCalledTimes(1)

    rerender(<PlaceBand name="Maison" onBackToPosition={vi.fn()} />)
    expect(screen.queryByRole('button', { name: t('place.save') })).toBeNull()
  })

  it('stands apart from the board: a sand band with its darker top edge, and « Ma position » outlined in the same ink', () => {
    render(<PlaceBand name="Maison" onBackToPosition={vi.fn()} />)

    expect(document.querySelector(componentMarkSelector(ComponentMark.PlaceBand))).not.toBeNull()
    expect(cssRuleOf(stylesheets, '.place-band')).toMatch(/background:\s*var\(--gate\)/)
    expect(cssRuleOf(stylesheets, '.place-band')).toMatch(/box-shadow:\s*inset 0 2px var\(--ongate\)/)
    expect(cssRuleOf(stylesheets, '.place-band-back')).toMatch(/border:\s*0\.13em solid var\(--ongate\)/)
    expect(cssRuleOf(stylesheets, '.place-band-around strong')).toMatch(/font-weight:\s*700/)
  })

  it('keeps its controls at least 48 px, and 24 px between saving and going back', () => {
    expect(cssRuleOf(stylesheets, '.place-band-back')).toMatch(/min-height:\s*max\(48px, 3\.2em\)/)
    expect(cssRuleOf(stylesheets, '.place-band-save')).toMatch(/width:\s*max\(48px, 3em\)/)
    expect(cssRuleOf(stylesheets, '.place-band-save')).toMatch(/margin-right:\s*max\(0px, 24px - 0\.5em\)/)
  })
})
