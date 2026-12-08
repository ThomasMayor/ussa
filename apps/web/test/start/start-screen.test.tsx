import { defaultClientStore, favouriteOf, TransportMode } from '@nearby-departures/core'
import { cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { StartScreen } from '../../src/start/start-screen.tsx'
import { memoryClientStorage } from '../support/client-storage.ts'
import { renderWithFavourites } from '../support/favourites.tsx'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'

const belAir = favouriteOf({ id: 'ch:1:sloid:7', name: 'Genève, Bel-Air', modes: [TransportMode.Tram] })
const withBelAir = memoryClientStorage({ ...defaultClientStore(), favourites: [belAir] })

function renderStart(storage = memoryClientStorage(), arrival = ArrivalKind.Opened, returnTo?: ReturnTarget) {
  const handlers = {
    onNearby: vi.fn<() => void>(),
    onOpen: vi.fn(),
    onSearch: vi.fn<(returnTo: ReturnTarget) => void>(),
  }
  renderWithFavourites(<StartScreen arrival={arrival} returnTo={returnTo} {...handlers} />, storage)

  return handlers
}

function searchButtons(): HTMLElement[] {
  return screen.queryAllByRole('button', { name: t('search.placeholder') })
}

afterEach(() => {
  cleanup()
})

describe("Page d'accueil (FR-008, FR-008b, FR-008e, AS-2.1)", () => {
  it('opens on its heading and offers the stops nearby, then the favourites under « Favoris »', () => {
    const { onNearby } = renderStart(withBelAir)

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('start.title') }))
    fireEvent.click(screen.getByRole('button', { name: t('start.nearby') }))
    expect(onNearby).toHaveBeenCalledOnce()
    expect(screen.getByRole('heading', { level: 2, name: t('favourites.title') })).toBeDefined()
  })

  it('offers the search as a button under the stops nearby, with favourites, and none in its header', () => {
    const { onSearch } = renderStart(withBelAir)

    expect(searchButtons()).toHaveLength(1)
    expect(document.querySelector('header')?.querySelector(focusMarkSelector(FocusMark.HeaderSearch))).toBeNull()
    expect(searchButtons()[0]?.closest('.start-choices')).not.toBeNull()
    fireEvent.click(searchButtons()[0] ?? document.body)
    expect(onSearch).toHaveBeenCalledWith({ kind: ReturnTargetKind.StartSearch })
  })

  it('says how to mark a stop and offers the same search button, the card holding none, when it has no favourite', () => {
    const { onSearch } = renderStart()

    expect(screen.getByRole('heading', { level: 2, name: t('favourites.empty.title') })).toBeDefined()
    expect(searchButtons()).toHaveLength(1)
    expect(document.querySelector('.state-actions')).toBeNull()
    fireEvent.click(searchButtons()[0] ?? document.body)
    expect(onSearch).toHaveBeenCalledWith({ kind: ReturnTargetKind.StartSearch })
  })

  it('puts the focus back on the search button when the rider comes back from the search', () => {
    renderStart(withBelAir, ArrivalKind.Returned, { kind: ReturnTargetKind.StartSearch })

    expect(document.activeElement).toBe(searchButtons()[0])
  })

  it('puts the focus back on the choice the rider came from (the back rule)', () => {
    renderStart(withBelAir, ArrivalKind.Returned, { kind: ReturnTargetKind.NearbyChoice })

    expect(document.activeElement?.matches(focusMarkSelector(FocusMark.NearbyChoice))).toBe(true)
  })

  it('puts the focus back on the favourite the rider came from', () => {
    renderStart(withBelAir, ArrivalKind.Returned, { kind: ReturnTargetKind.Favourite, stopId: belAir.id })

    expect(document.activeElement?.getAttribute('data-favourite-id')).toBe(belAir.id)
  })
})
