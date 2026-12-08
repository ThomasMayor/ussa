import { maximumSearchQueryLength, minimumSearchQueryLength, TransportMode } from '@nearby-departures/core'
import { fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import { modeBadgeClasses } from '../../src/board/line-badge.tsx'
import { announce } from '../../src/i18n/announce.ts'
import { numberText } from '../../src/i18n/number.ts'
import { t } from '../../src/i18n/t.ts'
import { cssRuleOf } from '../support/css-rules.ts'
import {
  announcement,
  endSearches,
  field,
  pause,
  plainpalais,
  renderSearch,
  results,
  searchCard,
  searches,
  settle,
  startSearches,
} from '../support/search-harness.tsx'

const stylesheets = import.meta.glob<string>('../../src/styles/search.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

function ruleOf(selector: string): string {
  return cssRuleOf(stylesheets, selector)
}

beforeEach(() => {
  startSearches()
})

afterEach(() => {
  endSearches()
})

describe('SearchScreen (FR-027, AS-7.2, design SearchScreen)', () => {
  it('puts the focus in the search field', () => {
    renderSearch()
    expect(document.activeElement).toBe(field())
  })

  it('leaves the focus alone when the rider comes back to a search with its text, so the keyboard does not hide the results', () => {
    renderSearch('plainp')
    expect(document.activeElement).not.toBe(field())
  })

  it('closes the keyboard on the search key', () => {
    renderSearch()
    fireEvent.submit(screen.getByRole('search'))
    expect(document.activeElement).not.toBe(field())
  })

  it('takes at most the characters the server accepts, and no autocorrection', () => {
    renderSearch()
    expect(field().maxLength).toBe(maximumSearchQueryLength)
    expect(field().getAttribute('autocorrect')).toBe('off')
  })

  it('reports what the rider types', () => {
    const { onQueryChange } = renderSearch()
    fireEvent.input(field(), { target: { value: 'plainp' } })
    expect(onQueryChange).toHaveBeenCalledWith('plainp')
  })

  it('asks nothing under 2 characters', async () => {
    renderSearch(' p ')
    await settle()
    expect(searches.asked).toEqual([])
    expect(results()).toHaveLength(0)
  })

  it('asks with the position it is given, so the nearest stops come first (spec session 2026-11-28)', async () => {
    const rider = { latitude: 46.2047, longitude: 6.143 }
    renderSearch('plainp', {}, { position: rider })
    await settle()
    expect(searches.askedFrom).toEqual([rider])
  })

  it('asks again once with the position that arrives after the first answer, keeping the list on screen meanwhile', async () => {
    const rider = { latitude: 46.2047, longitude: 6.143 }
    const { update } = renderSearch('plainp')
    await settle()
    expect(results()).toHaveLength(2)

    searches.held = true
    update('plainp', rider)
    await settle()
    expect(results()).toHaveLength(2)

    update('plainp', { latitude: 46.21, longitude: 6.15 })
    await settle()
    expect(searches.asked).toEqual(['plainp', 'plainp'])
    expect(searches.askedFrom).toEqual([undefined, rider])
  })

  it('asks again once with the first position of a return, keeping the list on screen meanwhile (006 FR-031)', async () => {
    const before = { latitude: 46.2047, longitude: 6.143 }
    const onTheReturn = { latitude: 46.2102, longitude: 6.1424 }
    const { update } = renderSearch('plainp', {}, { position: before })
    await settle()

    searches.held = true
    update('plainp', onTheReturn, 1)
    await settle()
    expect(results()).toHaveLength(2)

    update('plainp', { latitude: 46.2103, longitude: 6.1424 }, 1)
    await settle()
    expect(searches.askedFrom).toEqual([before, onTheReturn])
  })

  it('asks without a position when none is known', async () => {
    renderSearch('plainp')
    await settle()
    expect(searches.askedFrom).toEqual([undefined])
  })

  it('lists the matching stops by name, with their locality and modes', async () => {
    renderSearch('plainp')
    await settle()
    expect(searches.asked).toEqual(['plainp'])
    const [first, second] = results()
    expect(first?.querySelector('.search-result-name')?.textContent).toBe('Plainpalais')
    expect(first?.querySelector('.search-result-locality')?.textContent).toBe('Genève')
    expect(first?.textContent).toContain(`${t('mode.bus')} et ${t('mode.tram')}`)
    expect(second?.querySelector('.search-result-name')?.textContent).toBe('Genève')
    expect(second?.querySelector('.search-result-locality')).toBeNull()
  })

  it('never shows the stops of an earlier query while the new one is searches.asked', async () => {
    const { update } = renderSearch()
    update('plainp')
    await pause()
    expect(results()).toHaveLength(2)
    const heard = screen.getByRole('status').textContent
    searches.held = true
    update('cornavin')
    await pause()
    expect(results()).toHaveLength(0)
    expect(screen.queryByText(t('search.noResult.title'))).toBeNull()
    expect(screen.getByRole('status').textContent).toBe(heard)
  })

  it('never shows the "no stop" of an earlier query while the new one is searches.asked', async () => {
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [] } }
    const { update } = renderSearch('zzqx')
    await settle()
    searches.held = true
    update('co')
    await settle()
    expect(screen.queryByText(t('search.noResult.title'))).toBeNull()
  })

  it('opens the stop the rider picks', async () => {
    const { onPick } = renderSearch('plainp')
    await settle()
    const first = results()[0]
    if (first === undefined) {
      throw new Error('No result')
    }

    fireEvent.click(first)
    expect(onPick).toHaveBeenCalledWith(plainpalais)
  })

  it('says when no stop matches, on a sand card with no action, titled as the one h1', async () => {
    searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [] } }
    const { update } = renderSearch()
    update('zzqx')
    await pause()

    expect(within(searchCard()).getByRole('heading', { level: 1 }).textContent).toBe(t('search.noResult.title'))
    expect(searchCard().querySelector('.state-text')?.textContent).toBe(t('search.noResult.text'))
    expect(searchCard().querySelector('.state-tone-sand')).not.toBeNull()
    expect(within(searchCard()).queryAllByRole('button')).toEqual([])
    expect(announcement()).toBe(announce(t('search.noResult.title')))
  })

  it('goes back on "Retour"', () => {
    const { onBack } = renderSearch()
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('shows the hint under 2 letters, with the minimum through numberText', async () => {
    const { update } = renderSearch()
    const hint = () => document.querySelector('.search-hint')?.textContent

    expect(hint()).toBe(t('search.hint', { n: numberText(minimumSearchQueryLength) }))
    expect(field().getAttribute('aria-describedby')).toBe(document.querySelector('.search-hint')?.id)
    update(' p ')
    await settle()
    expect(hint()).toBe(t('search.hint', { n: numberText(minimumSearchQueryLength) }))
    update('plainp')
    await settle()
    expect(hint()).toBeUndefined()
    expect(field().getAttribute('aria-describedby')).toBeNull()
  })

  it('draws each mode of a result as a chip in its mode colour, the names said once for screen readers', async () => {
    const { update } = renderSearch()
    update('plainp')
    await settle()
    const chips = [...(results()[0]?.querySelectorAll('.search-result-mode') ?? [])]

    expect(chips.map((chip) => chip.className)).toEqual([
      `search-result-mode ${modeBadgeClasses(TransportMode.Bus)}`,
      `search-result-mode ${modeBadgeClasses(TransportMode.Tram)}`,
    ])
    expect(results()[0]?.querySelector('.search-result-modes')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('puts the back button and the field in the band header, the field 3em high with a .13em edge and a .75em radius', () => {
    renderSearch()
    const header = document.querySelector('header.board-header.search-header')

    expect(header?.contains(screen.getByRole('button', { name: t('board.back') }))).toBe(true)
    expect(header?.contains(field())).toBe(true)
    expect(field().classList.contains('search-field')).toBe(true)
    expect(ruleOf('.search-field')).toMatch(/(^|\s)height:\s*max\(48px,\s*3em\);/)
    expect(ruleOf('.search-field')).toMatch(/border:\s*0\.13em solid var\(--onband\)/)
    expect(ruleOf('.search-field')).toMatch(/border-radius:\s*0\.75em/)
  })
})
