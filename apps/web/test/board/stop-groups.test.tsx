import { BoardView, favouriteOf } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { t } from '../../src/i18n/t.ts'
import { nearbyChrome, now, station, viewOf } from '../support/board-screen-fixtures.ts'
import { renderWithFavourites } from '../support/favourites.tsx'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function favouriteToggles(): HTMLElement[] {
  return screen.queryAllByRole('button', { name: new RegExp(`^${t('favourites.toggle', { stop: '' })}`) })
}

describe('the favourite control on the "by stop" headers (FR-011a, AS-4.1, AS-4.2)', () => {
  it('carries the control beside the heading of each stop, never inside it', () => {
    renderWithFavourites(<BoardScreen chrome={{ ...nearbyChrome(), boardView: BoardView.ByStop }} view={viewOf({})} />)

    const toggles = favouriteToggles()
    expect(toggles.map((toggle) => toggle.getAttribute('aria-label'))).toEqual([
      t('favourites.toggle', { stop: 'Bel-Air' }),
      t('favourites.toggle', { stop: 'Genève' }),
    ])
    for (const toggle of toggles) {
      expect(toggle.previousElementSibling?.tagName).toBe('H2')
      expect(toggle.closest('h2')).toBeNull()
    }
  })

  it("marks the header's stop with a copy of its name and modes", async () => {
    const { storage } = renderWithFavourites(
      <BoardScreen chrome={{ ...nearbyChrome(), boardView: BoardView.ByStop }} view={viewOf({})} />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Genève' }) }))
      await vi.runOnlyPendingTimersAsync()
    })

    expect(storage.read().favourites).toEqual([
      favouriteOf({ id: station.id, name: station.name, modes: station.modes }),
    ])
  })

  it('offers no control on the rows of the "by line" view', () => {
    renderWithFavourites(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)

    expect(favouriteToggles()).toEqual([])
  })
})
