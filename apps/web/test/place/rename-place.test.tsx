import { maximumPlaceNameLength } from '@nearby-departures/core'
import { cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { isTooLongToSave, RenamePlaceForm, typedPlaceNameOf } from '../../src/place/rename-place.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { nextFrame } from '../support/frames.ts'
import { maison } from '../support/places.ts'
import { forgetScrollIntoView, watchScrollIntoView } from '../support/scroll-into-view.ts'

const family = '👨\u200D👩\u200D👧'

function renderForm(place = maison) {
  const onSubmit = vi.fn<(typed: string) => void>()
  const onCancel = vi.fn<() => void>()
  renderAnnounced(<RenamePlaceForm place={place} onSubmit={onSubmit} onCancel={onCancel} />)

  return { onSubmit, onCancel }
}

function renderOpenForm() {
  return renderAnnounced(<RenamePlaceForm place={maison} onSubmit={vi.fn()} onCancel={vi.fn()} />)
}

function field(): HTMLInputElement {
  return screen.getByRole('textbox', { name: t('favourites.rename.field') })
}

function type(text: string): void {
  fireEvent.input(field(), { target: { value: text } })
}

async function heard(): Promise<string> {
  await nextFrame()

  return screen.getByRole('status').textContent.trim()
}

let scrolledIntoView: Mock<(options?: ScrollIntoViewOptions) => void>

beforeEach(() => {
  scrolledIntoView = watchScrollIntoView()
})

afterEach(() => {
  cleanup()
  forgetScrollIntoView()
})

describe('the name typed in the rename field (FR-012, rule 28)', () => {
  const longDefault = `Près de l'arrêt ${'Chêne-Bougeries, '.repeat(2)}Grange-Canal`

  it('takes what is typed up to 40 visible characters', () => {
    expect(typedPlaceNameOf('Maison', 'Maiso', 'Lieu enregistré')).toBe('Maison')
    expect(typedPlaceNameOf('a'.repeat(40), 'a'.repeat(39), 'Lieu enregistré')).toBe('a'.repeat(40))
  })

  it('keeps what fits of a text added at the end or pasted over the name, never splitting a character', () => {
    expect(typedPlaceNameOf('a'.repeat(45), '', 'Lieu enregistré')).toBe('a'.repeat(40))
    expect(typedPlaceNameOf('b'.repeat(45), 'Maison', 'Lieu enregistré')).toBe('b'.repeat(40))
    expect(typedPlaceNameOf('b'.repeat(45), 'a'.repeat(40), 'Lieu enregistré')).toBe('b'.repeat(40))
    expect(typedPlaceNameOf(`${'a'.repeat(39)}${family}b`, 'a'.repeat(39), 'Lieu enregistré')).toBe(
      `${'a'.repeat(39)}${family}`,
    )
  })

  it('refuses a character typed in the middle of a full name, instead of dropping its last one', () => {
    const full = 'abcdefghij'.repeat(4)

    expect(typedPlaceNameOf(`abcdeX${full.slice(5)}`, full, 'Lieu enregistré')).toBe(full)
    expect(typedPlaceNameOf(`${full}X`, full, 'Lieu enregistré')).toBe(full)
  })

  it('lets the default name stand whole, though it may pass 40 characters, and lets it be shortened one character at a time', () => {
    const oneLess = longDefault.slice(0, -1)

    expect(longDefault.length).toBeGreaterThan(maximumPlaceNameLength + 1)
    expect(typedPlaceNameOf(longDefault, longDefault, longDefault)).toBe(longDefault)
    expect(typedPlaceNameOf(oneLess, longDefault, longDefault)).toBe(oneLess)
    expect(typedPlaceNameOf(`${oneLess}xy`, oneLess, longDefault)).toBe(oneLess)
    expect(typedPlaceNameOf(longDefault, oneLess, longDefault)).toBe(longDefault)
  })

  it('cannot be saved while it is longer than 40 characters, unless it is the default name', () => {
    expect(isTooLongToSave(longDefault, longDefault)).toBe(false)
    expect(isTooLongToSave(` ${longDefault} `, longDefault)).toBe(false)
    expect(isTooLongToSave(longDefault.slice(0, -1), longDefault)).toBe(true)
    expect(isTooLongToSave('a'.repeat(40), longDefault)).toBe(false)
    expect(isTooLongToSave(`  ${'a'.repeat(40)}  `, longDefault)).toBe(false)
  })
})

describe('the rename form of a place row (FR-012, AS-3.2, rule 28)', () => {
  it('opens on the field « Nom du lieu », holding the name, selected', () => {
    renderForm()

    expect(document.activeElement).toBe(field())
    expect(field().value).toBe('Maison')
    expect(field().selectionStart).toBe(0)
    expect(field().selectionEnd).toBe('Maison'.length)
  })

  it('comes into view when it opens, and again when the screen keyboard changes the room', () => {
    const { visualViewport } = window
    const listeners = new EventTarget()
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: listeners })
    const { unmount } = renderOpenForm()

    expect(scrolledIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })

    listeners.dispatchEvent(new Event('resize'))
    expect(scrolledIntoView).toHaveBeenCalledTimes(2)

    unmount()
    listeners.dispatchEvent(new Event('resize'))
    expect(scrolledIntoView).toHaveBeenCalledTimes(2)
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visualViewport })
  })

  it('says what an empty name gives and how long the name is, read with the field', () => {
    renderForm()
    const described = (field().getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)

    expect(described).toEqual([
      "Vide\u00A0: le nom d'origine, «\u00A0Près de l'arrêt Bel-Air\u00A0»",
      '6 caractères sur 40',
    ])
  })

  it('shows the counter to the eye only, beside its spoken twin', () => {
    renderForm()
    type('Chez moi')

    const shown = screen.getByText('8 / 40')
    expect(shown.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByText('8 caractères sur 40').classList.contains('visually-hidden')).toBe(true)
  })

  it('stops at 40 visible characters, in the field itself', () => {
    renderForm()

    type(`${'a'.repeat(39)}${family}b`)

    expect(field().value).toBe(`${'a'.repeat(39)}${family}`)
    expect(screen.getByText('40 / 40')).toBeTruthy()
  })

  it('says once that the limit is reached, and again only after the name went under it', async () => {
    renderForm()

    type('a'.repeat(40))
    expect(await heard()).toBe('Longueur maximale atteinte. 40 caractères.')
    const saidAtFirst = screen.getByRole('status').textContent

    type('Maison')
    type('b'.repeat(45))
    expect(await heard()).toBe('Longueur maximale atteinte. 40 caractères.')
    expect(screen.getByRole('status').textContent).not.toBe(saidAtFirst)
  })

  it('says nothing about the limit while the name stays at it', async () => {
    const { onSubmit } = renderForm()
    type('a'.repeat(40))
    await heard()
    const status = screen.getByRole('status')
    const said = status.textContent

    type('a'.repeat(41))

    await nextFrame()
    expect(status.textContent).toBe(said)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('keeps the caret where the rider typed when a character is refused in the middle of a full name', () => {
    renderForm()
    const full = 'abcdefghij'.repeat(4)
    type(full)
    const typedInTheMiddle = `abcdeX${full.slice(5)}`
    field().value = typedInTheMiddle
    field().setSelectionRange(6, 6)

    fireEvent.input(field())

    expect(field().value).toBe(full)
    expect(field().selectionStart).toBe(5)
    expect(field().selectionEnd).toBe(5)
  })

  it('counts one character in the singular for a screen reader', () => {
    renderForm()
    type('M')

    expect(screen.getByText('1 caractère sur 40')).toBeTruthy()
  })

  it('counts an empty field in the singular too, as French does', () => {
    renderForm()
    type('')

    expect(screen.getByText('0 caractère sur 40')).toBeTruthy()
  })

  it('opens a default name longer than 40 characters whole, says nothing about the limit when it is shortened, and waits for 40 to save', async () => {
    const longDefault = `Près de l'arrêt ${'Chêne-Bougeries, '.repeat(2)}Grange-Canal`
    const { onSubmit } = renderForm({ ...maison, name: longDefault, defaultName: longDefault })
    const save = screen.getByRole<HTMLButtonElement>('button', { name: t('favourites.rename.save') })
    expect(field().value).toBe(longDefault)
    expect(save.disabled).toBe(false)

    type(longDefault.slice(0, -1))

    expect(field().value).toBe(longDefault.slice(0, -1))
    expect(await heard()).toBe('')
    expect(save.disabled).toBe(true)
    fireEvent.submit(field())
    expect(onSubmit).not.toHaveBeenCalled()

    type('Grange-Canal')
    expect(save.disabled).toBe(false)
    fireEvent.submit(field())
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('Grange-Canal')
  })

  it('saves with Enter and with « Enregistrer », giving what was typed', () => {
    const { onSubmit } = renderForm()
    type('  Chez moi ')

    fireEvent.submit(field())
    fireEvent.click(screen.getByRole('button', { name: t('favourites.rename.save') }))

    expect(onSubmit.mock.calls).toEqual([['  Chez moi '], ['  Chez moi ']])
    expect(screen.getByRole('button', { name: t('favourites.rename.save') }).getAttribute('type')).toBe('submit')
  })

  it('gives an empty field as it is: the list turns it into the default name', () => {
    const { onSubmit } = renderForm()
    type('')

    fireEvent.submit(field())

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('')
  })

  it('cancels with its own « Annuler », which saves nothing', () => {
    const { onSubmit, onCancel } = renderForm()
    type('Bureau')

    fireEvent.click(screen.getByRole('button', { name: t('favourites.rename.cancel') }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('is a real form: no page reload on submit', () => {
    renderForm()
    const submitted = new Event('submit', { cancelable: true, bubbles: true })

    field().form?.dispatchEvent(submitted)

    expect(submitted.defaultPrevented).toBe(true)
  })
})
