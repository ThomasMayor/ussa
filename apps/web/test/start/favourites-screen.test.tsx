import { defaultClientStore, favouriteOf, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { countTitleOf, FavouritesScreen } from '../../src/start/favourites-screen.tsx'
import { memoryClientStorage } from '../support/client-storage.ts'
import { renderWithFavourites } from '../support/favourites.tsx'
import { bureau, maison } from '../support/places.ts'

const belAir = favouriteOf({ id: 'ch:1:sloid:7', name: 'Genève, Bel-Air', modes: [TransportMode.Tram] })
const withBelAir = memoryClientStorage({ ...defaultClientStore(), favourites: [belAir] })

function renderFavourites(storage = memoryClientStorage()) {
  const handlers = {
    onBack: vi.fn<() => void>(),
    onOpen: vi.fn(),
    onSearch: vi.fn<(returnTo: ReturnTarget) => void>(),
  }
  renderWithFavourites(<FavouritesScreen arrival={ArrivalKind.Opened} returnTo={undefined} {...handlers} />, storage)

  return handlers
}

function searchButtons(): HTMLElement[] {
  return screen.queryAllByRole('button', { name: t('search.placeholder') })
}

afterEach(() => {
  cleanup()
})

describe('Favoris (FR-017a, FR-008e, AS-5.5)', () => {
  it('opens on its heading with the same list, the count as its heading, and no nearby choice nor search', () => {
    const { onOpen } = renderFavourites(withBelAir)

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('favourites.title') }))
    expect(screen.getByRole('heading', { level: 2, name: t('favourites.count.one', { n: '1' }) })).toBeDefined()
    expect(screen.queryByRole('button', { name: new RegExp(`^${t('start.nearby')}`) })).toBeNull()
    expect(searchButtons()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: /^Bel-Air/ }))
    expect(onOpen).toHaveBeenCalledWith(belAir)
  })

  it('counts « 0 arrêt » in the singular while the undo of the last favourite is offered', async () => {
    renderFavourites(memoryClientStorage({ ...defaultClientStore(), favourites: [belAir] }))
    fireEvent.click(screen.getByRole('button', { name: t('favourites.edit') }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t('favourites.remove', { stop: 'Bel-Air' }) }))
      await Promise.resolve()
    })

    expect(await screen.findByRole('heading', { level: 2, name: t('favourites.count.one', { n: '0' }) })).toBeDefined()
  })

  it('gives the focus to the empty card when « Modifier » ends the undo of the last favourite (review F, S5)', async () => {
    renderFavourites(memoryClientStorage({ ...defaultClientStore(), favourites: [belAir] }))
    fireEvent.click(screen.getByRole('button', { name: t('favourites.edit') }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t('favourites.remove', { stop: 'Bel-Air' }) }))
      await Promise.resolve()
    })
    const edit = await screen.findByRole('button', { name: t('favourites.edit') })
    edit.focus()

    fireEvent.click(edit)

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: t('favourites.empty.title') }))
  })

  it('says how to mark a stop and offers the search when empty', () => {
    const { onSearch } = renderFavourites()

    expect(screen.getByRole('heading', { level: 2, name: t('favourites.empty.title') })).toBeDefined()
    fireEvent.click(searchButtons()[0] ?? document.body)
    expect(onSearch).toHaveBeenCalledWith({ kind: ReturnTargetKind.StateSearch })
  })
})

describe('the heading of Favoris with places (003 rule 29: it joins the parts that are not zero)', () => {
  it('counts stops and places apart, each in its number', () => {
    expect(countTitleOf(3, 2)).toBe('3 arrêts et 2 lieux')
    expect(countTitleOf(1, 1)).toBe('1 arrêt et 1 lieu')
    expect(countTitleOf(0, 2)).toBe('2 lieux')
    expect(countTitleOf(0, 1)).toBe('1 lieu')
    expect(countTitleOf(3, 0)).toBe('3 arrêts')
    expect(countTitleOf(0, 0)).toBe('0 arrêt')
  })

  it('heads the list of a store that holds both, and lists every entry', () => {
    renderFavourites(memoryClientStorage({ ...defaultClientStore(), favourites: [maison, belAir, bureau] }))

    expect(screen.getByRole('heading', { level: 2, name: '1 arrêt et 2 lieux' })).toBeDefined()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('opens a place with the entry it lists', () => {
    const { onOpen } = renderFavourites(memoryClientStorage({ ...defaultClientStore(), favourites: [maison] }))

    fireEvent.click(screen.getByRole('button', { name: /Maison$/ }))

    expect(onOpen).toHaveBeenCalledExactlyOnceWith(maison)
  })
})
