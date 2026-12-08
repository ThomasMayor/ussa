import { ApiErrorCode, BoardScreenState } from '@nearby-departures/core'
import { cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiFailure, ApiOutcome } from '../../src/api/api-client.ts'
import { ArrivalKind, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import {
  announcement,
  countPause,
  endSearches,
  field,
  geneve,
  oneFrameAndItsEffects,
  pause,
  plainpalais,
  renderSearch,
  results,
  searchCard,
  searches,
  searchTime,
  settle,
  startSearches,
  wait,
} from '../support/search-harness.tsx'

beforeEach(() => {
  startSearches()
})

afterEach(() => {
  endSearches()
})

const failureCases: [string, ApiFailure, boolean, string][] = [
  [
    'the network is missing',
    { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline },
    false,
    t('state.offline.text'),
  ],
  [
    'our server does not answer',
    { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline },
    true,
    t('state.serverUnreachable.text'),
  ],
  [
    'the stop list is still loading',
    { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError, code: ApiErrorCode.StopIndexUnavailable },
    true,
    announce(t('state.stopIndexLoading.title'), t('state.stopIndexLoading.text')),
  ],
  [
    'our server has a problem',
    { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError },
    true,
    announce(t('state.serverError.title'), t('state.serverError.text')),
  ],
]

describe('SearchScreen announcements and Réessayer (handoff §2, Round 3 search)', () => {
  it('announces how many stops match, after a 600 ms pause in the typing (handoff §2)', async () => {
    const { update } = renderSearch()
    update('plainp')
    await settle()
    expect(results()).toHaveLength(2)
    expect(announcement()).toBe('')

    await wait(countPause - oneFrameAndItsEffects - 1)
    expect(announcement()).toBe('')
    await wait(1)
    await settle()
    expect(announcement()).toBe(announce(t('search.resultCount', { n: 2 })))

    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }
    update('plainpa')
    await pause()
    expect(announcement()).toBe(announce(t('search.oneResult')))
  })

  it('waits for the rider to stop typing: each key starts the pause again', async () => {
    const { update } = renderSearch()
    for (const query of ['pla', 'plai', 'plain', 'plainp']) {
      update(query)
      await wait(countPause / 2)
    }

    expect(announcement()).toBe('')

    await pause()

    expect(announcement()).toBe(announce(t('search.resultCount', { n: 2 })))
  })

  it('sends nothing new while the rider types and the count stays the same (Round 3)', async () => {
    const { update } = renderSearch()
    update('plainp')
    await pause()
    const heard = screen.getByRole('status').textContent

    for (const query of ['plainpa', 'plainpal']) {
      update(query)
      await pause()
      expect(screen.getByRole('status').textContent).toBe(heard)
    }

    expect(heard.trim()).toBe(announce(t('search.resultCount', { n: 2 })))
    expect(screen.getByRole('status').textContent).toBe(heard)
  })

  it.each(failureCases)(
    'says "Recherche impossible." and why when %s, on a warning card with Réessayer, even while typing',
    async (_case, failure, deviceOnline, reason) => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(deviceOnline)
      searches.answer = failure
      const { update } = renderSearch()
      update('plai')
      await settle()
      update('plainp')
      await pause()

      expect(within(searchCard()).getByRole('heading', { level: 1 }).textContent).toBe(t('search.failed.title'))
      expect(searchCard().querySelector('.state-text')?.textContent).toBe(reason)
      expect(searchCard().querySelector('.state-tone-warn')).not.toBeNull()
      expect(
        within(searchCard())
          .getAllByRole('button')
          .map((button) => [button.textContent, button.classList.contains('state-action-primary')]),
      ).toEqual([[t('state.action.retry'), true]])
      expect(announcement()).toBe(announce(t('search.failed.title'), reason))
    },
  )

  it('tries again on Réessayer: the focus goes to the field, "Recherche relancée." is heard, then the count (constitution IV)', async () => {
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }
    const { update } = renderSearch()
    update('plainp')
    await pause()
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais, geneve] } }
    searches.held = true

    const retry = screen.getByRole('button', { name: t('state.action.retry') })
    retry.focus()
    fireEvent.click(retry)
    await settle()

    expect(searches.asked).toEqual(['plainp', 'plainp'])
    expect(document.activeElement).toBe(field())
    expect(document.querySelector('.search-screen .state-message')).toBeNull()
    expect(announcement()).toBe(announce(t('announce.searchRetry')))
  })

  it('says the count once the retried search answers, without waiting for a pause', async () => {
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }
    const { update } = renderSearch()
    update('plainp')
    await pause()
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }

    fireEvent.click(screen.getByRole('button', { name: t('state.action.retry') }))
    await settle()
    await settle()

    expect(results()).toHaveLength(1)
    expect(announcement()).toBe(announce(t('search.oneResult')))
  })

  it('says the outcome of a Réessayer on the search the screen opened with, before any typing', async () => {
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }
    renderSearch('plainp')
    await pause()
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }
    searches.answerDelay = searchTime

    fireEvent.click(screen.getByRole('button', { name: t('state.action.retry') }))
    await settle()
    await wait(searchTime)
    await settle()

    expect(announcement()).toBe(announce(t('search.oneResult')))
  })

  it('says the failure again after a Réessayer that fails, and again after a second one', async () => {
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }
    const failed = announce(
      t('search.failed.title'),
      announce(t('state.serverError.title'), t('state.serverError.text')),
    )
    const { update } = renderSearch()
    update('plainp')
    await pause()
    const heard: string[] = [screen.getByRole('status').textContent]
    searches.answerDelay = searchTime

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: t('state.action.retry') }))
      await settle()
      heard.push(screen.getByRole('status').textContent)
      await wait(searchTime)
      await settle()
      heard.push(screen.getByRole('status').textContent)
      expect(searches.asked).toHaveLength(1 + attempt)
    }

    expect(heard.map((text) => text.trim())).toEqual([
      failed,
      announce(t('announce.searchRetry')),
      failed,
      announce(t('announce.searchRetry')),
      failed,
    ])
    expect(heard.slice(1).every((text, index) => text !== heard[index])).toBe(true)
  })

  it('says a failure of the search fetched again on Retour, and gives the focus to the field when the pick leaves (review cycle 28)', async () => {
    renderSearch('plainp')
    await pause()
    cleanup()
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }
    searches.answerDelay = searchTime

    renderSearch(
      'plainp',
      {},
      { arrival: ArrivalKind.Returned, returnTo: { kind: ReturnTargetKind.Result, stopId: geneve.id } },
    )
    await settle()
    expect(document.activeElement).toBe(results()[1])

    await wait(searchTime)
    await settle()

    expect(document.activeElement).toBe(field())
    expect(announcement()).toBe(
      announce(t('search.failed.title'), announce(t('state.serverError.title'), t('state.serverError.text'))),
    )
  })

  it('waits for the pause again when the rider types on during a retry (review cycle 28)', async () => {
    searches.answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }
    const { update } = renderSearch()
    update('plainp')
    await pause()
    searches.held = true
    fireEvent.click(screen.getByRole('button', { name: t('state.action.retry') }))
    await settle()
    searches.held = false
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }

    update('plainpa')
    await settle()

    expect(results()).toHaveLength(1)
    expect(announcement()).toBe(announce(t('announce.searchRetry')))

    await pause()

    expect(announcement()).toBe(announce(t('search.oneResult')))
  })

  it('says the search is open on Retour from a stop board, focuses the pick, and does not say the count again', async () => {
    renderSearch('plainp')
    await pause()
    cleanup()

    renderSearch(
      'plainp',
      {},
      { arrival: ArrivalKind.Returned, returnTo: { kind: ReturnTargetKind.Result, stopId: geneve.id } },
    )
    await pause()

    expect(document.activeElement).toBe(results()[1])
    expect(announcement()).toBe(announce(t('announce.searchOpen')))
  })
})
