import { favouriteOf, StartChoiceKind, TransportMode } from '@nearby-departures/core'
import { act, cleanup, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import {
  control,
  heard,
  items,
  openButton,
  renderList,
  startEditing,
  storedIds,
  storeWith,
  tap,
} from '../support/favourites-list.tsx'

const belAir = favouriteOf({
  id: 'ch:1:sloid:7',
  name: 'Genève, Bel-Air',
  modes: [TransportMode.Tram, TransportMode.Bus],
})
const plainpalais = favouriteOf({ id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] })
const cornavin = favouriteOf({ id: '8501008', name: 'Genève', modes: [TransportMode.Train] })

afterEach(() => {
  cleanup()
})

describe('FavouritesList, the shared list of FR-008b (AS-1.5, AS-3.1, AS-3.2)', () => {
  it("shows each favourite's name, locality, modes and removed mark from its copy, in the rider's order", () => {
    renderList(memoryClientStorage(storeWith([belAir, { ...cornavin, removedFromStopList: true }])))

    const [first, second] = items()
    expect(first?.querySelector('.search-result-name')?.textContent).toBe('Bel-Air')
    expect(first?.querySelector('.search-result-locality')?.textContent).toBe('Genève')
    expect(first?.textContent).toContain(`${t('mode.tram')} et ${t('mode.bus')}`)
    expect(first?.querySelector('.favourite-removed-mark')).toBeNull()
    expect(second?.querySelector('.favourite-removed-mark')?.textContent).toBe(t('board.stopNotFoundShort'))
  })

  it('opens a favourite from its row', async () => {
    const { onOpen } = renderList(memoryClientStorage(storeWith([belAir])))

    await tap(openButton('Bel-Air'))

    expect(onOpen).toHaveBeenCalledExactlyOnceWith(belAir)
  })

  it('offers Monter, Descendre and Retirer only once « Modifier » is pressed', async () => {
    renderList(memoryClientStorage(storeWith([belAir, plainpalais])))
    expect(screen.queryByRole('button', { name: t('favourites.remove', { stop: 'Bel-Air' }) })).toBeNull()

    await startEditing()

    expect(screen.getByRole('button', { name: t('favourites.edit') }).getAttribute('aria-pressed')).toBe('true')
    expect(control(t('favourites.moveDown', { stop: 'Bel-Air' }))).toBeDefined()
    expect(control(t('favourites.moveUp', { stop: 'Plainpalais' }))).toBeDefined()
  })

  it('puts a spacer in place of Monter on the first row and of Descendre on the last', async () => {
    renderList(memoryClientStorage(storeWith([belAir, plainpalais, cornavin])))
    await startEditing()

    const [first, middle, last] = items()
    expect(screen.queryByRole('button', { name: t('favourites.moveUp', { stop: 'Bel-Air' }) })).toBeNull()
    expect(screen.queryByRole('button', { name: t('favourites.moveDown', { stop: 'Cornavin' }) })).toBeNull()
    expect(first?.querySelectorAll('.favourite-edit-spacer')).toHaveLength(1)
    expect(first?.querySelector('.favourite-edit-spacer + [data-move]')?.getAttribute('data-move')).toBe('Down')
    expect(middle?.querySelectorAll('.favourite-edit-spacer')).toHaveLength(0)
    expect(last?.querySelectorAll('.favourite-edit-spacer')).toHaveLength(1)
    expect(last?.querySelector('[data-move] + .favourite-edit-spacer')).not.toBeNull()
  })

  it('puts two spacers on a single favourite, which cannot move', async () => {
    renderList(memoryClientStorage(storeWith([belAir])))
    await startEditing()

    expect(items()[0]?.querySelectorAll('.favourite-edit-spacer')).toHaveLength(2)
    expect(items()[0]?.querySelectorAll('[data-move]')).toHaveLength(0)
  })

  it('moves a favourite down without dragging, keeps the focus on its control and says where it went', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, plainpalais, cornavin])))
    await startEditing()

    await tap(control(t('favourites.moveDown', { stop: 'Bel-Air' })))

    expect(storedIds(storage)).toEqual([plainpalais.id, belAir.id, cornavin.id])
    expect(document.activeElement).toBe(control(t('favourites.moveDown', { stop: 'Bel-Air' })))
    expect(heard()).toBe(announce(t('announce.favouriteMoved', { stop: 'Bel-Air', position: '2', count: '3' })))
  })

  it('moves a favourite up to the top, then gives the focus to its Descendre, Monter being gone', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, plainpalais, cornavin])))
    await startEditing()

    await tap(control(t('favourites.moveUp', { stop: 'Plainpalais' })))

    expect(storedIds(storage)).toEqual([plainpalais.id, belAir.id, cornavin.id])
    expect(document.activeElement).toBe(control(t('favourites.moveDown', { stop: 'Plainpalais' })))
    expect(heard()).toBe(announce(t('announce.favouriteMoved', { stop: 'Plainpalais', position: '1', count: '3' })))
  })

  it('moves a favourite down to the bottom, then gives the focus to its Monter, Descendre being gone', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, plainpalais, cornavin])))
    await startEditing()

    await tap(control(t('favourites.moveDown', { stop: 'Plainpalais' })))

    expect(storedIds(storage)).toEqual([belAir.id, cornavin.id, plainpalais.id])
    expect(document.activeElement).toBe(control(t('favourites.moveUp', { stop: 'Plainpalais' })))
    expect(heard()).toBe(announce(t('announce.favouriteMoved', { stop: 'Plainpalais', position: '3', count: '3' })))
  })

  it('removes a favourite at once, offers the undo in its place with the focus on « Annuler », and says so', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, plainpalais, cornavin])))
    await startEditing()

    await tap(control(t('favourites.remove', { stop: 'Plainpalais' })))

    expect(storedIds(storage)).toEqual([belAir.id, cornavin.id])
    expect(items()[1]?.textContent).toContain(t('favourites.undo.text', { stop: 'Plainpalais' }))
    expect(document.activeElement).toBe(control(t('favourites.undo.name', { stop: 'Plainpalais' })))
    expect(heard()).toBe(announce(t('announce.favouriteRemovedUndo', { stop: 'Plainpalais' })))
  })

  it('puts the favourite back at its place on « Annuler », with the focus on it', async () => {
    const { storage } = renderList(memoryClientStorage(storeWith([belAir, plainpalais, cornavin])))
    await startEditing()
    await tap(control(t('favourites.remove', { stop: 'Plainpalais' })))

    await tap(control(t('favourites.undo.name', { stop: 'Plainpalais' })))

    expect(storedIds(storage)).toEqual([belAir.id, plainpalais.id, cornavin.id])
    expect(document.activeElement).toBe(openButton('Plainpalais'))
    expect(heard()).toBe(announce(t('announce.favouriteRestored', { stop: 'Plainpalais' })))
  })

  it('keeps the undo with no timer, until the next action on the list', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderList(memoryClientStorage(storeWith([belAir, plainpalais])))
      await startEditing()
      await tap(control(t('favourites.remove', { stop: 'Bel-Air' })))

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10 * 60_000)
      })
      expect(screen.queryByRole('button', { name: t('favourites.undo.name', { stop: 'Bel-Air' }) })).not.toBeNull()

      await tap(control(t('favourites.edit')))
      expect(screen.queryByRole('button', { name: t('favourites.undo.name', { stop: 'Bel-Air' }) })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the list unchanged and says why when the phone refuses a remove, a move or an undo (FR-007)', async () => {
    const storage = refusingClientStorage(storeWith([belAir, plainpalais]))
    renderList(storage)
    await startEditing()

    await tap(control(t('favourites.remove', { stop: 'Bel-Air' })))
    const removeRefused = t('refused.message', { what: t('refused.favouriteRemove', { stop: 'Bel-Air' }) })
    expect(storedIds(storage)).toEqual([belAir.id, plainpalais.id])
    expect(document.querySelector('.message-strip')?.textContent).toBe(removeRefused)
    expect(heard()).toBe(announce(removeRefused))

    await tap(control(t('favourites.moveDown', { stop: 'Bel-Air' })))
    expect(storedIds(storage)).toEqual([belAir.id, plainpalais.id])
    expect(heard()).toBe(announce(t('refused.message', { what: t('refused.favouriteMove', { stop: 'Bel-Air' }) })))
  })

  it('restores the reopen favourite on undo, its choice unchanged, with no kept favourite board until its next answer', async () => {
    const storage = memoryClientStorage({
      ...storeWith([belAir, plainpalais]),
      startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id },
    })
    renderList(storage)
    await startEditing()
    await tap(control(t('favourites.remove', { stop: 'Plainpalais' })))

    await tap(control(t('favourites.undo.name', { stop: 'Plainpalais' })))

    expect(storage.read().startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: plainpalais.id })
  })

  it('shows 30 favourites', () => {
    const thirty = Array.from({ length: 30 }, (_unused, index) =>
      favouriteOf({
        id: `ch:1:sloid:${String(9000 + index)}`,
        name: `Genève, Arrêt ${String(index)}`,
        modes: [TransportMode.Bus],
      }),
    )
    renderList(memoryClientStorage(storeWith(thirty)))

    expect(items()).toHaveLength(30)
  })
})
