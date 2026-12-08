import { mapCoveredArea } from '@nearby-departures/core'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { savePositionOfferOf, SavePositionShortcut, useSavePosition } from '../../src/place/save-current-position.tsx'
import type { PositionFix } from '../../src/position/position-source.ts'
import { forgetScrollIntoView, watchScrollIntoView } from '../support/scroll-into-view.ts'

const good: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }
const poor: PositionFix = { ...good, accuracyMeters: 180.4 }
const shortcutName = 'Enregistrer ma position actuelle'
const confirmationTitle = 'Position imprécise\u00A0: à 180\u00A0m près'

interface HarnessProps {
  fix: PositionFix | undefined
  onSave: (fix: PositionFix) => void
  busy?: boolean
  awaitsNewPosition?: boolean
}

function Harness({ fix, onSave, busy = false, awaitsNewPosition = false }: HarnessProps) {
  const control = useSavePosition(fix === undefined ? undefined : { fix, busy, onSave, awaitsNewPosition })

  return control === undefined ? null : (
    <>
      <button type="button" onClick={control.startFromElsewhere}>
        {t('menu.savePosition')}
      </button>
      <SavePositionShortcut control={control} />
    </>
  )
}

function renderShortcut(fix: PositionFix | undefined = good) {
  const onSave = vi.fn<(fix: PositionFix) => void>()
  const rendered = render(<Harness fix={fix} onSave={onSave} />)

  return {
    onSave,
    show: (next: PositionFix | undefined, busy = false) => {
      rendered.rerender(<Harness fix={next} onSave={onSave} busy={busy} />)
    },
  }
}

function shortcut(): HTMLElement {
  return screen.getByRole('button', { name: shortcutName })
}

function tap(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }))
}

afterEach(cleanup)

describe('when the shortcut is offered (T074, FR-011a, AS-3.10, FR-007)', () => {
  const onSave = vi.fn<(fix: PositionFix) => void>()

  it('is offered with a position, around the rider, inside the area the map covers', () => {
    expect(savePositionOfferOf({ fix: good }, false, false, onSave)).toEqual({ fix: good, busy: false, onSave })
    expect(savePositionOfferOf({ fix: good }, false, true, onSave)?.busy).toBe(true)
  })

  it('is not offered without a position, nor with a place in use', () => {
    expect(savePositionOfferOf({ fix: undefined }, false, false, onSave)).toBeUndefined()
    expect(savePositionOfferOf({ fix: good }, true, false, onSave)).toBeUndefined()
  })

  it('is not offered outside the covered area, where no place can be saved', () => {
    expect(
      savePositionOfferOf({ fix: { ...good, latitude: 52.52, longitude: 13.405 } }, false, false, onSave),
    ).toBeUndefined()
    expect(
      savePositionOfferOf({ fix: { ...good, longitude: mapCoveredArea.west - 0.01 } }, false, false, onSave),
    ).toBeUndefined()
    expect(
      savePositionOfferOf({ fix: { ...good, longitude: mapCoveredArea.west + 0.01 } }, false, false, onSave),
    ).toBeDefined()
  })
})

describe('« Enregistrer ma position actuelle » (T074, FR-011a, AS-3.9, AS-3.10, rules 25 and 27)', () => {
  it('is a button a screen reader reaches, named by its text', () => {
    renderShortcut()

    expect(shortcut().tagName).toBe('BUTTON')
    expect(shortcut().getAttribute('aria-hidden')).toBeNull()
    expect(shortcut().tabIndex).toBe(0)
    expect(t('position.save')).toBe(shortcutName)
  })

  it('saves a good position at once: the last fix, and no question', () => {
    const { onSave } = renderShortcut(good)

    fireEvent.click(shortcut())

    expect(onSave).toHaveBeenCalledExactlyOnceWith(good)
    expect(screen.queryByRole('heading')).toBeNull()
    expect(shortcut()).toBeTruthy()
  })

  it('saves at once a position of exactly 100 m, and asks from just above', () => {
    const atTheLimit = renderShortcut({ ...good, accuracyMeters: 100 })
    fireEvent.click(shortcut())
    expect(atTheLimit.onSave).toHaveBeenCalledTimes(1)
    cleanup()

    const above = renderShortcut({ ...good, accuracyMeters: 100.5 })
    fireEvent.click(shortcut())
    expect(above.onSave).not.toHaveBeenCalled()
  })

  it('says the accuracy of a poor position before saving, in the place of the shortcut, with the focus on its title', () => {
    const { onSave } = renderShortcut(poor)

    fireEvent.click(shortcut())

    const title = screen.getByRole('heading', { level: 2, name: confirmationTitle })
    expect(onSave).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(title)
    expect(screen.getByText("Le lieu enregistré peut être décalé d'autant.")).toBeTruthy()
    expect(screen.queryByRole('button', { name: shortcutName })).toBeNull()
    expect(
      within(screen.getByRole('region', { name: confirmationTitle }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Enregistrer', 'Annuler'])
    expect(screen.getByRole('region', { name: confirmationTitle })).toBeTruthy()
  })

  it('brings the whole confirmation into view, its two controls included', () => {
    const scrolled = watchScrollIntoView()
    renderShortcut(poor)

    fireEvent.click(shortcut())

    expect(scrolled).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
    expect(scrolled.mock.contexts[0]).toBe(screen.getByRole('region', { name: confirmationTitle }))
    forgetScrollIntoView()
  })

  it('saves the position on « Enregistrer », and gives the focus back to the shortcut', () => {
    const { onSave } = renderShortcut(poor)
    fireEvent.click(shortcut())

    tap('Enregistrer')

    expect(onSave).toHaveBeenCalledExactlyOnceWith(poor)
    expect(document.activeElement).toBe(shortcut())
  })

  it('saves the last position known when « Enregistrer » is tapped, not the one it asked about', () => {
    const { onSave, show } = renderShortcut(poor)
    fireEvent.click(shortcut())
    const later = { ...poor, latitude: 46.2051, accuracyMeters: 140 }
    show(later)

    tap('Enregistrer')

    expect(onSave).toHaveBeenCalledExactlyOnceWith(later)
  })

  it('keeps saying the accuracy it asked about, though the position gets better meanwhile', () => {
    const { show } = renderShortcut(poor)
    fireEvent.click(shortcut())

    show({ ...poor, accuracyMeters: 20 })

    expect(screen.getByRole('heading', { level: 2, name: confirmationTitle })).toBeTruthy()
  })

  it('saves nothing more while a save is going on, and says it is busy', () => {
    const { onSave, show } = renderShortcut(good)
    show(good, true)

    fireEvent.click(shortcut())

    expect(onSave).not.toHaveBeenCalled()
    expect(shortcut().getAttribute('aria-busy')).toBe('true')

    show(good, false)
    fireEvent.click(shortcut())
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(shortcut().getAttribute('aria-busy')).toBe('false')
  })

  it('saves nothing on « Annuler », and gives the focus back to the shortcut', () => {
    const { onSave } = renderShortcut(poor)
    fireEvent.click(shortcut())

    tap('Annuler')

    expect(onSave).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(shortcut())
  })

  it('takes no focus when it merely appears', () => {
    renderShortcut(good)

    expect(document.activeElement).toBe(document.body)
  })

  it('leaves with its confirmation when the position is lost or a place is taken, and comes back without it', () => {
    const { show } = renderShortcut(poor)
    fireEvent.click(shortcut())

    show(undefined)
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()

    show(poor)
    expect(screen.queryByRole('heading')).toBeNull()
    expect(shortcut()).toBeTruthy()
  })
})

describe('the shortcut used from elsewhere: the menu entry (rule 26, focus table)', () => {
  function fromTheMenu(): void {
    fireEvent.click(screen.getByRole('button', { name: t('menu.savePosition') }))
  }

  it('saves a good position and puts the focus on the shortcut, where its message appears', () => {
    const { onSave } = renderShortcut(good)

    fromTheMenu()

    expect(onSave).toHaveBeenCalledExactlyOnceWith(good)
    expect(document.activeElement).toBe(shortcut())
  })

  it('opens the confirmation of a poor position with the focus on its title, as the shortcut does', () => {
    const { onSave } = renderShortcut(poor)

    fromTheMenu()

    expect(onSave).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: confirmationTitle }))
  })

  it('adds nothing while the confirmation is up, and puts the focus back on its title', () => {
    const { onSave } = renderShortcut(poor)
    fireEvent.click(shortcut())
    const title = screen.getByRole('heading')
    screen.getByRole('button', { name: t('menu.savePosition') }).focus()

    fromTheMenu()

    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getAllByRole('heading')).toEqual([title])
    expect(document.activeElement).toBe(title)
  })

  it('saves nothing and asks nothing new while the confirmation is up, though a better position has come', () => {
    const { onSave, show } = renderShortcut(poor)
    fireEvent.click(shortcut())
    show(good)

    fromTheMenu()

    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 2, name: confirmationTitle })).toBeTruthy()
  })
})

describe('a save asked for with the position from before an absence (006 FR-031, 003 FR-011a)', () => {
  const moved: PositionFix = { ...good, latitude: 46.2102 }

  function renderOnReturn(fix: PositionFix = good) {
    const onSave = vi.fn<(saved: PositionFix) => void>()
    const rendered = render(<Harness fix={fix} onSave={onSave} awaitsNewPosition />)

    return {
      onSave,
      show: (next: PositionFix | undefined, awaitsNewPosition = false) => {
        rendered.rerender(<Harness fix={next} onSave={onSave} awaitsNewPosition={awaitsNewPosition} />)
      },
    }
  }

  async function elapse(milliseconds: number): Promise<void> {
    await act(() => {
      vi.advanceTimersByTime(milliseconds)
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([shortcutName, t('menu.savePosition')])(
    'waits for the new position, then saves that one, once (%s)',
    async (name) => {
      const { onSave, show } = renderOnReturn()
      tap(name)
      tap(name)
      await elapse(500)
      expect(onSave).not.toHaveBeenCalled()
      expect(shortcut().getAttribute('aria-busy')).toBe('true')

      show(moved)
      await elapse(0)
      expect(onSave.mock.calls).toEqual([[moved]])
      expect(shortcut().getAttribute('aria-busy')).toBe('false')

      await elapse(5000)
      expect(onSave).toHaveBeenCalledTimes(1)
    },
  )

  it('asks about the accuracy of the new position when it is poor', async () => {
    const { onSave, show } = renderOnReturn()
    tap(shortcutName)
    show(poor)
    await elapse(0)

    expect(screen.getByRole('heading', { name: confirmationTitle })).toBe(document.activeElement)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('keeps the focus on the shortcut while it waits, asked from the menu with a poor accuracy', () => {
    renderOnReturn(poor)
    tap(t('menu.savePosition'))

    expect(document.activeElement).toBe(shortcut())
  })

  it('saves the last known position after 2 seconds without a new one', async () => {
    const { onSave } = renderOnReturn()
    tap(shortcutName)
    await elapse(1999)
    expect(onSave).not.toHaveBeenCalled()

    await elapse(1)
    expect(onSave.mock.calls).toEqual([[good]])
  })

  it('waits as well when the accuracy had been accepted before the absence', async () => {
    const onSave = vi.fn<(saved: PositionFix) => void>()
    const rendered = render(<Harness fix={poor} onSave={onSave} />)
    tap(shortcutName)
    rendered.rerender(<Harness fix={poor} onSave={onSave} awaitsNewPosition />)
    tap(t('position.accuracy.save'))
    await elapse(500)
    expect(onSave).not.toHaveBeenCalled()

    rendered.rerender(<Harness fix={moved} onSave={onSave} />)
    await elapse(0)
    expect(onSave.mock.calls).toEqual([[moved]])
  })

  it('forgets the tap when the save is no longer offered', async () => {
    const { onSave, show } = renderOnReturn()
    tap(shortcutName)
    show(undefined)
    await elapse(5000)
    show(moved)
    await elapse(5000)

    expect(onSave).not.toHaveBeenCalled()
  })
})
