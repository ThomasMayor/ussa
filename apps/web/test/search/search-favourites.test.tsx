import { favouriteOf } from '@nearby-departures/core'
import { act, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import {
  endSearches,
  oneFrameAndItsEffects,
  plainpalais,
  renderSearch,
  results,
  settle,
  startSearches,
  wait,
} from '../support/search-harness.tsx'

const toggleName = t('favourites.toggle', { stop: 'Plainpalais' })

function resultItems(): HTMLElement[] {
  return within(screen.getByRole('list', { name: t('search.results') })).getAllByRole('listitem')
}

async function tapToggle(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: toggleName }))
    await Promise.resolve()
  })
  await wait(oneFrameAndItsEffects)
}

beforeEach(() => {
  startSearches()
})

afterEach(() => {
  endSearches()
})

describe('the favourite control on a search result (FR-002, AS-1.3, research R11)', () => {
  it('makes each result a list item holding the open button, then the control', async () => {
    renderSearch('plainp')
    await settle()

    const [first] = resultItems()
    const buttons = first === undefined ? [] : within(first).getAllByRole('button')

    expect(buttons).toEqual([results()[0], screen.getByRole('button', { name: toggleName })])
    expect(first?.querySelectorAll('[data-stop-id]')).toHaveLength(1)
  })

  it('marks the result with a copy of its name and modes, without opening its board, the focus and the query kept', async () => {
    const { onPick, onQueryChange, storage } = renderSearch('plainp')
    await settle()
    const toggle = screen.getByRole('button', { name: toggleName })
    toggle.focus()

    await tapToggle()

    expect(storage.read().favourites).toEqual([
      favouriteOf({ id: plainpalais.id, name: plainpalais.name, modes: plainpalais.modes }),
    ])
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(onPick).not.toHaveBeenCalled()
    expect(onQueryChange).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(toggle)
    expect(screen.getByRole('status').textContent.trim()).toBe(
      announce(t('announce.favouriteAdded', { stop: 'Plainpalais' })),
    )
  })

  it('unmarks it again with one more tap (SC-002)', async () => {
    const { storage } = renderSearch('plainp')
    await settle()

    await tapToggle()
    await tapToggle()

    expect(storage.read().favourites).toEqual([])
    expect(screen.getByRole('button', { name: toggleName }).getAttribute('aria-pressed')).toBe('false')
  })
})
