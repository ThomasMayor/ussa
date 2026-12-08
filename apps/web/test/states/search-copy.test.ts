import { BoardScreenState } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import {
  searchAnnouncementOf,
  searchFailureOf,
  searchNoResultOf,
  StateIcon,
  StateTone,
} from '../../src/states/state-copy.ts'
import { failed, offline, serverError, stopIndexLoading, unreachable } from '../support/failure-contexts.ts'

describe('searchFailureOf: why a search failed (Round 3, Rules: Copy)', () => {
  it('says the network is missing, with the text alone', () => {
    expect(searchFailureOf(offline)).toEqual({
      icon: StateIcon.Warn,
      tone: StateTone.Warn,
      title: 'Recherche impossible',
      text: 'Pas de connexion au réseau.',
    })
  })

  it('says our server does not answer, with the text alone', () => {
    expect(searchFailureOf(unreachable)).toEqual({
      icon: StateIcon.Warn,
      tone: StateTone.Warn,
      title: t('search.failed.title'),
      text: 'Le téléphone semble connecté, mais notre serveur ne répond pas.',
    })
  })

  it('names the stop list still loading, with its title and its text', () => {
    expect(searchFailureOf(stopIndexLoading)).toEqual({
      icon: StateIcon.Warn,
      tone: StateTone.Warn,
      title: t('search.failed.title'),
      text: 'Liste des arrêts en chargement. Réessayez dans un instant.',
    })
  })

  it('names a problem of our server, with its title and its text', () => {
    expect(searchFailureOf(serverError)).toEqual({
      icon: StateIcon.Warn,
      tone: StateTone.Warn,
      title: t('search.failed.title'),
      text: 'Problème de notre serveur. Réessayez dans un instant.',
    })
  })

  it('gives any other server-side cause its title and its text', () => {
    expect(searchFailureOf(failed(BoardScreenState.ProviderUnavailable)).text).toBe(
      `${t('state.providerDown.title')}. ${t('state.providerDown.text')}`,
    )
  })
})

describe('searchNoResultOf: the card of a search that finds nothing (prototype noResult)', () => {
  it('draws the search icon on the sand tone', () => {
    expect(searchNoResultOf()).toEqual({
      icon: StateIcon.Search,
      tone: StateTone.Sand,
      title: t('search.noResult.title'),
      text: t('search.noResult.text'),
    })
  })
})

describe('searchAnnouncementOf: what the search says (handoff §4, Round 3)', () => {
  it('says nothing before the first answer', () => {
    expect(searchAnnouncementOf(undefined, undefined)).toBe('')
  })

  it('says that no stop was found, from search.noResult.title', () => {
    expect(searchNoResultOf().title).toBe('Aucun arrêt trouvé')
    expect(searchAnnouncementOf(0, undefined)).toBe('Aucun arrêt trouvé.')
  })

  it('says how many stops were found', () => {
    expect(searchAnnouncementOf(1, undefined)).toBe('1 arrêt trouvé.')
    expect(searchAnnouncementOf(12, undefined)).toBe('12 arrêts trouvés.')
  })

  it('says "Recherche impossible." then the reason, for each reason', () => {
    expect(searchAnnouncementOf(undefined, searchFailureOf(offline))).toBe(
      'Recherche impossible. Pas de connexion au réseau.',
    )
    expect(searchAnnouncementOf(undefined, searchFailureOf(unreachable))).toBe(
      'Recherche impossible. Le téléphone semble connecté, mais notre serveur ne répond pas.',
    )
    expect(searchAnnouncementOf(0, searchFailureOf(stopIndexLoading))).toBe(
      'Recherche impossible. Liste des arrêts en chargement. Réessayez dans un instant.',
    )
    expect(searchAnnouncementOf(undefined, searchFailureOf(serverError))).toBe(
      'Recherche impossible. Problème de notre serveur. Réessayez dans un instant.',
    )
  })
})
