import { favouriteOf, TransportMode } from '@nearby-departures/core'
import { cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import {
  control,
  heard,
  items,
  renderList,
  startEditing,
  storedIds,
  storeWith,
  tap,
} from '../support/favourites-list.tsx'
import { bureau, maison } from '../support/places.ts'
import { forgetScrollIntoView, watchScrollIntoView } from '../support/scroll-into-view.ts'

const belAir = favouriteOf({ id: 'ch:1:sloid:7', name: 'Genève, Bel-Air', modes: [TransportMode.Tram] })
const plainpalais = favouriteOf({ id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] })
const quotedMaison = '«\u00A0Maison\u00A0»'

function placeButton(name: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^Lieu\\s?:\\s*${name}$`) })
}

function renameField(): HTMLInputElement {
  return screen.getByRole('textbox', { name: t('favourites.rename.field') })
}

async function rename(typed: string): Promise<void> {
  fireEvent.input(renameField(), { target: { value: typed } })
  await tap(control(t('favourites.rename.save')))
}

beforeEach(() => {
  watchScrollIntoView()
})

afterEach(() => {
  cleanup()
  forgetScrollIntoView()
})

describe('saved places in the favourites list (T073, FR-013, AS-3.3, AS-3.7, rule 44)', () => {
  it('lists stops and places in the one order the rider gave them', () => {
    renderList(memoryClientStorage(storeWith([maison, belAir, bureau, plainpalais])))

    expect(items().map((item) => item.querySelector('.search-result-name')?.textContent)).toEqual([
      'Lieu\u00A0: Maison',
      'Bel-Air',
      'Lieu\u00A0: Lieu enregistré',
      'Plainpalais',
    ])
  })

  it('tells a place from a stop: a pin before its name, « Lieu : » for a screen reader, no locality, no mode', () => {
    renderList(memoryClientStorage(storeWith([maison, belAir])))
    const [place, stop] = items()

    expect(placeButton('Maison')).toBeTruthy()
    expect(place?.querySelector('.favourite-place-open svg')).not.toBeNull()
    expect(place?.querySelector('.visually-hidden')?.textContent).toBe(t('place.label'))
    expect(place?.querySelector('.search-result-locality')).toBeNull()
    expect(place?.textContent).not.toContain(t('mode.tram'))
    expect(stop?.querySelector('.favourite-place-open')).toBeNull()
    expect(stop?.textContent).not.toContain('Lieu')
  })

  it('opens a place from its row, giving the entry', async () => {
    const { onOpen } = renderList(memoryClientStorage(storeWith([belAir, maison])))

    await tap(placeButton('Maison'))

    expect(onOpen).toHaveBeenCalledExactlyOnceWith(maison)
  })

  it('shows the list for a store that holds only places', () => {
    renderList(memoryClientStorage(storeWith([maison])))

    expect(items()).toHaveLength(1)
    expect(screen.queryByText(t('favourites.empty.title'))).toBeNull()
  })

  it('offers Renommer, Monter, Descendre and Retirer on a place in edit mode, and no Renommer on a stop', async () => {
    renderList(memoryClientStorage(storeWith([belAir, maison, plainpalais])))
    await startEditing()
    const [stop, place] = items()

    expect(
      within(place ?? document.body)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      null,
      t('favourites.rename', { name: quotedMaison }),
      t('favourites.moveUp', { stop: quotedMaison }),
      t('favourites.moveDown', { stop: quotedMaison }),
      t('favourites.remove', { stop: quotedMaison }),
    ])
    expect(place?.querySelector('.favourite-edit-group')?.children).toHaveLength(4)
    expect(within(stop ?? document.body).queryByRole('button', { name: /^Renommer/ })).toBeNull()
    expect(t('favourites.rename', { name: quotedMaison })).toBe('Renommer «\u00A0Maison\u00A0»')
  })

  it('offers no edit control outside edit mode', () => {
    renderList(memoryClientStorage(storeWith([maison])))

    expect(screen.queryByRole('button', { name: /^Renommer/ })).toBeNull()
  })
})

describe('moving and removing a place (AS-3.4: exactly as a stop, in one shared order)', () => {
  it('moves a place past a stop and says its new rank among all the entries', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([maison, belAir, plainpalais])))
    await startEditing()

    await tap(control(t('favourites.moveDown', { stop: quotedMaison })))

    expect(storedIds(storage)).toEqual([belAir.id, maison.id, plainpalais.id])
    expect(heard()).toBe('«\u00A0Maison\u00A0» déplacé\u00A0: 2 sur 3.')
    expect(document.activeElement).toBe(control(t('favourites.moveDown', { stop: quotedMaison })))
  })

  it('moves a stop past a place: the place is a row like another', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, maison])))
    await startEditing()

    await tap(control(t('favourites.moveDown', { stop: 'Bel-Air' })))

    expect(storedIds(storage)).toEqual([maison.id, belAir.id])
    expect(heard()).toBe('Bel-Air déplacé\u00A0: 2 sur 2.')
  })

  it('removes a place with the undo where its row was, and puts it back at its place with its name', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, maison, plainpalais])))
    await startEditing()

    await tap(control(t('favourites.remove', { stop: quotedMaison })))

    expect(storedIds(storage)).toEqual([belAir.id, plainpalais.id])
    expect(items()[1]?.textContent).toContain('«\u00A0Maison\u00A0» retiré des favoris')
    expect(heard()).toBe('«\u00A0Maison\u00A0» retiré des favoris. Annuler est proposé.')

    await tap(control(t('favourites.undo.name', { stop: quotedMaison })))

    expect(storage.read().favourites).toEqual([belAir, maison, plainpalais])
    expect(document.activeElement).toBe(placeButton('Maison'))
    expect(heard()).toBe('«\u00A0Maison\u00A0» remis dans les favoris.')
  })

  it('shows the undo of a stop where its row was among places', async () => {
    renderList(memoryClientStorage(storeWith([maison, bureau, belAir, plainpalais])))
    await startEditing()

    await tap(control(t('favourites.remove', { stop: 'Bel-Air' })))

    expect(items()).toHaveLength(4)
    expect(items()[2]?.textContent).toContain(t('favourites.undo.text', { stop: 'Bel-Air' }))
  })

  it('says a refused move with the name of the place, and changes nothing', async () => {
    const storage = refusingClientStorage(storeWith([maison, belAir]))
    renderList(storage)
    await startEditing()

    await tap(control(t('favourites.moveDown', { stop: quotedMaison })))

    expect(storedIds(storage)).toEqual([maison.id, belAir.id])
    expect(heard()).toBe(
      "«\u00A0Maison\u00A0» n'a pas pu être déplacé. Le téléphone ne peut pas enregistrer ce changement.",
    )
  })

  it('says the name of a place that holds « · » as one name', async () => {
    const office = { ...maison, name: 'Bureau · 3e étage' }
    renderList(memoryClientStorage(storeWith([office, belAir])))
    await startEditing()

    await tap(control(t('favourites.moveDown', { stop: '«\u00A0Bureau · 3e étage\u00A0»' })))

    expect(heard()).toBe('«\u00A0Bureau, 3e étage\u00A0» déplacé\u00A0: 2 sur 2.')
  })
})

describe('renaming a place in its row (T072, FR-012, AS-3.2, rule 28)', () => {
  async function openTheForm(storage = memoryClientStorage(storeWith([belAir, maison]))) {
    const rendered = renderList(storage)
    await startEditing()
    await tap(control(t('favourites.rename', { name: quotedMaison })))

    return rendered
  }

  it('turns the row into the form, in place, and keeps the other rows', async () => {
    await openTheForm()

    expect(items()).toHaveLength(2)
    expect(items()[1]?.querySelector('form')).not.toBeNull()
    expect(document.activeElement).toBe(renameField())
    expect(renameField().value).toBe('Maison')
  })

  it('shows the new name in the list, says it, and goes back to Renommer of that row', async () => {
    const { storage } = await openTheForm()

    await rename(' Chez moi ')

    expect(storage.read().favourites[1]).toEqual({ ...maison, name: 'Chez moi' })
    expect(items()[1]?.querySelector('form')).toBeNull()
    expect(items()[1]?.textContent).toContain('Chez moi')
    expect(heard()).toBe('Lieu renommé\u00A0: Chez moi.')
    expect(document.activeElement).toBe(control(t('favourites.rename', { name: '«\u00A0Chez moi\u00A0»' })))
  })

  it('gives the default name back for an empty name, and says it', async () => {
    const { storage } = await openTheForm()

    await rename('   ')

    expect(storage.read().favourites[1]).toEqual({ ...maison, name: "Près de l'arrêt Bel-Air" })
    expect(heard()).toBe("Lieu renommé\u00A0: Près de l'arrêt Bel-Air.")
  })

  it('closes on the same name without writing, and still says the name', async () => {
    const { storage } = await openTheForm()
    const before = storage.read()

    await rename('Maison')

    expect(storage.read()).toBe(before)
    expect(items()[1]?.querySelector('form')).toBeNull()
    expect(heard()).toBe('Lieu renommé\u00A0: Maison.')
  })

  it('goes back to Renommer on « Annuler », with nothing written and nothing said', async () => {
    const { storage } = await openTheForm()
    const before = storage.read()
    fireEvent.input(renameField(), { target: { value: 'Bureau' } })

    await tap(control(t('favourites.rename.cancel')))

    expect(storage.read()).toBe(before)
    expect(document.activeElement).toBe(control(t('favourites.rename', { name: quotedMaison })))
    expect(heard()).toBe('')
  })

  it('stays in the field when the device refuses, says so, and never shows the new name', async () => {
    const storage = refusingClientStorage(storeWith([belAir, maison]))
    await openTheForm(storage)

    await rename('Chez moi')

    expect(storage.read().favourites[1]).toEqual(maison)
    expect(items()[1]?.querySelector('form')).not.toBeNull()
    expect(document.activeElement).toBe(renameField())
    expect(heard()).toBe(
      "«\u00A0Maison\u00A0» n'a pas pu être renommé. Le téléphone ne peut pas enregistrer ce changement.",
    )
    expect(document.querySelector('.message-strip-text')?.textContent).toContain("n'a pas pu être renommé")
  })

  it('renames one place at a time, and closes the form when the list leaves edit mode', async () => {
    await openTheForm(memoryClientStorage(storeWith([maison, bureau])))

    await tap(control(t('favourites.rename', { name: '«\u00A0Lieu enregistré\u00A0»' })))
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(renameField().value).toBe('Lieu enregistré')

    await tap(screen.getByRole('button', { name: t('favourites.edit') }))
    expect(screen.queryByRole('textbox')).toBeNull()

    await tap(screen.getByRole('button', { name: t('favourites.edit') }))
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
