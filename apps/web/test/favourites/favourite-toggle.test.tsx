import { defaultClientStore, favouriteOf, type StopCopy, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { FavouriteChange, favouriteChangeOf, FavouriteToggle } from '../../src/favourites/favourite-toggle.tsx'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { ScreenMessageStrip } from '../../src/ui/screen-message.tsx'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { renderWithFavourites } from '../support/favourites.tsx'
import { nextFrame } from '../support/frames.ts'
import { maison } from '../support/places.ts'

const belAir: StopCopy = { id: 'ch:1:sloid:7', name: 'Genève, Bel-Air', modes: [TransportMode.Tram, TransportMode.Bus] }
const toggleName = t('favourites.toggle', { stop: 'Bel-Air' })

function toggle(): HTMLElement {
  return screen.getByRole('button', { name: toggleName })
}

async function tap(element: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(element)
    await Promise.resolve()
  })
  await nextFrame()
}

function heard(): string {
  return screen.getByRole('status').textContent.trim()
}

function strip(): Element | null {
  return document.querySelector('.message-strip')
}

function refusedMark(): Element | null {
  return toggle().querySelector('.favourite-toggle-refused')
}

afterEach(() => {
  cleanup()
})

describe('FavouriteChange (data-model.md Other closed sets: FavouriteChange)', () => {
  it('is Added or Removed when the phone keeps the change, Refused otherwise', () => {
    expect(favouriteChangeOf(false, true)).toBe(FavouriteChange.Added)
    expect(favouriteChangeOf(true, true)).toBe(FavouriteChange.Removed)
    expect(favouriteChangeOf(false, false)).toBe(FavouriteChange.Refused)
    expect(favouriteChangeOf(true, false)).toBe(FavouriteChange.Refused)
  })
})

describe('FavouriteToggle (FR-001, FR-002, AS-1.1, AS-1.2, research R11)', () => {
  it('names the stop, keeps its name constant, and says by its state whether the stop is a favourite', () => {
    renderWithFavourites(<FavouriteToggle stop={belAir} />)

    expect(toggle().getAttribute('aria-pressed')).toBe('false')
  })

  it('marks the stop with a copy of its name and modes, shows it pressed and says so', async () => {
    const { storage } = renderWithFavourites(<FavouriteToggle stop={belAir} />)

    await tap(toggle())

    await waitFor(() => {
      expect(toggle().getAttribute('aria-pressed')).toBe('true')
    })
    expect(storage.read().favourites).toEqual([favouriteOf(belAir)])
    expect(heard()).toBe(announce(t('announce.favouriteAdded', { stop: 'Bel-Air' })))
  })

  it('unmarks a favourite and says so', async () => {
    const storage = memoryClientStorage({
      ...defaultClientStore(),
      favourites: [favouriteOf(belAir)],
    })
    renderWithFavourites(<FavouriteToggle stop={belAir} />, storage)
    expect(toggle().getAttribute('aria-pressed')).toBe('true')

    await tap(toggle())

    await waitFor(() => {
      expect(toggle().getAttribute('aria-pressed')).toBe('false')
    })
    expect(storage.read().favourites).toEqual([])
    expect(heard()).toBe(announce(t('announce.favouriteRemoved', { stop: 'Bel-Air' })))
  })

  it('stays unpressed when the phone refuses to keep the mark, says so, and shows the message and its mark (FR-007)', async () => {
    renderWithFavourites(
      <>
        <ScreenMessageStrip />
        <FavouriteToggle stop={belAir} />
      </>,
      refusingClientStorage(),
    )

    await tap(toggle())

    const refusal = t('refused.message', { what: t('refused.favouriteAdd', { stop: 'Bel-Air' }) })
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    expect(strip()?.textContent).toBe(refusal)
    expect(refusedMark()?.textContent).toBe(t('favourites.refusedMark'))
    expect(heard()).toBe(announce(refusal))
  })

  it('marks only the star whose change was refused', async () => {
    const station: StopCopy = { id: '8501008', name: 'Genève', modes: [TransportMode.Train] }
    renderWithFavourites(
      <>
        <FavouriteToggle stop={belAir} />
        <FavouriteToggle stop={station} />
      </>,
      refusingClientStorage(),
    )

    await tap(toggle())

    expect(refusedMark()).not.toBeNull()
    expect(
      screen
        .getByRole('button', { name: t('favourites.toggle', { stop: 'Genève' }) })
        .querySelector('.favourite-toggle-refused'),
    ).toBeNull()
  })

  it('says a refused unmark the same way, the stop still a favourite', async () => {
    const stored = { ...defaultClientStore(), favourites: [favouriteOf(belAir)] }
    renderWithFavourites(<FavouriteToggle stop={belAir} />, refusingClientStorage(stored))

    await tap(toggle())

    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(heard()).toBe(announce(t('refused.message', { what: t('refused.favouriteRemove', { stop: 'Bel-Air' }) })))
  })

  it('keeps the message until the next action on the screen', async () => {
    renderWithFavourites(
      <>
        <ScreenMessageStrip />
        <FavouriteToggle stop={belAir} />
        <button type="button">{t('board.back')}</button>
      </>,
      refusingClientStorage(),
    )
    await tap(toggle())
    expect(strip()).not.toBeNull()

    await tap(screen.getByRole('button', { name: t('board.back') }))

    expect(strip()).toBeNull()
    expect(refusedMark()).toBeNull()
  })
})

describe('FavouriteToggle in a list that holds saved places (003 FR-013)', () => {
  it('marks a stop at the end of the list, after the places, and unmarks it without touching them', async () => {
    const storage = memoryClientStorage({ ...defaultClientStore(), favourites: [maison] })
    renderWithFavourites(<FavouriteToggle stop={belAir} />, storage)
    expect(toggle().getAttribute('aria-pressed')).toBe('false')

    await tap(toggle())

    await waitFor(() => {
      expect(toggle().getAttribute('aria-pressed')).toBe('true')
    })
    expect(storage.read().favourites).toEqual([maison, favouriteOf(belAir)])

    await tap(toggle())

    await waitFor(() => {
      expect(toggle().getAttribute('aria-pressed')).toBe('false')
    })
    expect(storage.read().favourites).toEqual([maison])
  })
})
