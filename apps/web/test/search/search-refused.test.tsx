import { BoardScreenState, defaultClientStore } from '@nearby-departures/core'
import { act, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { type ApiFailure, ApiOutcome } from '../../src/api/api-client.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { accessOver, newToken, tokenInUse } from '../support/access.ts'
import { memoryClientStorage } from '../support/client-storage.ts'
import {
  announcement,
  endSearches,
  field,
  pause,
  plainpalais,
  renderSearch,
  searches,
  searchTime,
  settle,
  startSearches,
  wait,
} from '../support/search-harness.tsx'

const refusal: ApiFailure = { outcome: ApiOutcome.Failed, state: BoardScreenState.NotActivated }
const refusalSaid = announce(
  t('search.failed.title'),
  announce(t('state.notActivated.refused.title'), t('state.notActivated.refused.text', { app: t('app.name') })),
)
const position = { latitude: 46.2, longitude: 6.14 }

function activationField(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>(t('activation.field.label'))
}

function renderRefusedSearch() {
  searches.answer = refusal
  const storage = memoryClientStorage({ ...defaultClientStore(), accessToken: tokenInUse })
  const access = accessOver(storage)

  return renderSearch('plainp', {}, { storage, access, position })
}

async function comeBackToThePage(): Promise<void> {
  await act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}

async function activateFromTheSearch(): Promise<void> {
  searches.answerDelay = searchTime
  fireEvent.input(activationField(), { target: { value: newToken } })
  screen.getByRole('button', { name: t('activation.confirm') }).focus()
  fireEvent.click(screen.getByRole('button', { name: t('activation.confirm') }))
  await settle()
}

beforeEach(() => {
  startSearches()
})

afterEach(() => {
  endSearches()
})

describe('a refused search while the rider copies their link (006 FR-001, FR-004, Review E I1)', () => {
  it('keeps the field, its text and the focus when the rider comes back, and asks nothing again', async () => {
    renderRefusedSearch()
    await pause()
    const shown = activationField()
    shown.value = 'half'
    shown.focus()

    await comeBackToThePage()

    expect(activationField()).toBe(shown)
    expect(shown.value).toBe('half')
    expect(document.activeElement).toBe(shown)
    expect(searches.asked).toHaveLength(1)
  })

  it('keeps them too when a new position comes, with or without network', async () => {
    const { update } = renderRefusedSearch()
    await pause()
    const shown = activationField()
    shown.focus()
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }

    update('plainp', { latitude: 46.21, longitude: 6.15 }, 1)
    await settle()
    await comeBackToThePage()

    expect(activationField()).toBe(shown)
    expect(document.activeElement).toBe(shown)
    expect(searches.asked).toHaveLength(1)
  })

  it('never sends the focus to the search field, where a paste would be searched', async () => {
    renderRefusedSearch()
    await pause()

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: t('search.failed.title') }))
  })

  it('leaves the rider who types in the search field there, and searches their next text', async () => {
    const { update } = renderRefusedSearch()
    field().focus()
    await pause()
    expect(document.activeElement).toBe(field())

    update('plainpa')
    await pause()

    expect(searches.asked).toEqual(['plainp', 'plainpa'])
    expect(document.activeElement).toBe(field())
  })
})

describe('activating from a refused search (006 FR-006, Review E I2)', () => {
  it('searches again with the focus on the search field, and says what it found', async () => {
    renderRefusedSearch()
    await pause()
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }

    await activateFromTheSearch()
    expect(announcement()).toBe(refusalSaid)
    await wait(searchTime)
    await settle()

    expect(document.activeElement).toBe(field())
    expect(announcement()).toBe(announce(t('search.oneResult')))
    expect(searches.asked).toEqual(['plainp', 'plainp'])
  })

  it('says a second refusal again, with the focus on its card', async () => {
    renderRefusedSearch()
    await pause()
    const heard = screen.getByRole('status').textContent

    await activateFromTheSearch()
    await wait(searchTime)
    await settle()

    expect(announcement()).toBe(refusalSaid)
    expect(screen.getByRole('status').textContent).not.toBe(heard)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: t('search.failed.title') }))
  })
})
