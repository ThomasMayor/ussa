import { describe, expect, it } from 'vitest'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'

describe('announce (handoff §4, Round 3: one derivation rule for what a screen reader hears)', () => {
  it('capitalises each part between " · ", joins the parts with ". " and ends with a period', () => {
    expect(announce('données anciennes · tirer pour actualiser')).toBe('Données anciennes. Tirer pour actualiser.')
    expect(announce("serveur injoignable · tableau d'il y a 2 min")).toBe(
      "Serveur injoignable. Tableau d'il y a 2 min.",
    )
  })

  it('adds no final period after "…" or after a period', () => {
    expect(announce('localisation…')).toBe('Localisation…')
    expect(announce('Cherchez-le à nouveau.')).toBe('Cherchez-le à nouveau.')
  })

  it('capitalises an accented first letter', () => {
    expect(announce("à l'instant")).toBe("À l'instant.")
  })

  it('leaves a part that starts with a figure as it is', () => {
    expect(announce('1 arrêt trouvé')).toBe('1 arrêt trouvé.')
    expect(announce('12 arrêts trouvés')).toBe('12 arrêts trouvés.')
  })

  it('joins several texts as parts, without doubling the period a part already has', () => {
    expect(announce('Accès à la position refusé', 'Cherchez un arrêt par son nom.')).toBe(
      'Accès à la position refusé. Cherchez un arrêt par son nom.',
    )
    expect(announce('Réessayez dans un instant.', 'tableau gardé')).toBe('Réessayez dans un instant. Tableau gardé.')
    expect(announce('chargement des départs…', 'tableau gardé')).toBe('Chargement des départs… Tableau gardé.')
  })

  it('says nothing for an empty text, and skips empty parts', () => {
    expect(announce('')).toBe('')
    expect(announce()).toBe('')
    expect(announce('', 'trains masqués')).toBe('Trains masqués.')
    expect(announce('trains masqués', '')).toBe('Trains masqués.')
    expect(announce('a', '', 'b')).toBe('A. B.')
    expect(announce('a ·  · b')).toBe('A. B.')
  })

  it('trims the spaces around each part', () => {
    expect(announce(' trains masqués ')).toBe('Trains masqués.')
    expect(announce('données anciennes  ·  tirer pour actualiser ')).toBe('Données anciennes. Tirer pour actualiser.')
  })

  it('turns a banner and a search count into what is heard', () => {
    expect(announce(t('board.banner.stale'))).toBe('Données anciennes. Tirer pour actualiser.')
    expect(announce(t('search.resultCount', { n: 3 }))).toBe('3 arrêts trouvés.')
  })
})
