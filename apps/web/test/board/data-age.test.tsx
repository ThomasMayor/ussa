import { BoardScreenState } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { ageText, DataAge, DataAgeFace, DataAgeKind, dataAgeReadingOf, shownAgeOf } from '../../src/board/data-age.tsx'

const second = 1000
const minute = 60 * second
const hour = 60 * minute
const generated = Date.parse('2026-11-19T07:31:58.107+01:00')
const generatedAt = new Date(generated).toISOString()

afterEach(() => {
  cleanup()
})

describe('ageText (FR-022)', () => {
  it.each([
    [2 * minute, t('age.minutes', { n: 2 })],
    [2 * minute + 59 * second, t('age.minutes', { n: 2 })],
    [59 * minute + 59 * second, t('age.minutes', { n: 59 })],
    [hour, t('age.hours', { n: 1 })],
    [14 * hour + 50 * minute, t('age.hours', { n: 14 })],
    [24 * hour, t('age.days', { n: 1 })],
    [3 * 24 * hour + hour, t('age.days', { n: 3 })],
  ])('says %i ms as %s, rounded down', (age, shown) => {
    expect(ageText(age)).toBe(shown)
  })
})

describe('shownAgeOf (FR-022, constitution II: no running age below the stale threshold)', () => {
  it('gives no age up to 2 min', () => {
    expect(shownAgeOf(generatedAt, generated + 40 * second)).toBeUndefined()
    expect(shownAgeOf(generatedAt, generated + 2 * minute)).toBeUndefined()
  })

  it('gives the age in minutes beyond 2 min', () => {
    expect(shownAgeOf(generatedAt, generated + 2 * minute + 1)).toBe(t('age.minutes', { n: 2 }))
    expect(shownAgeOf(generatedAt, generated + 14 * minute)).toBe('14\u00A0min')
  })
})

function renderAge(now: number, state = BoardScreenState.Live, onRefresh = vi.fn()) {
  render(<DataAge generatedAt={generatedAt} now={now} state={state} onRefresh={onRefresh} />)
  const button = screen.getByRole('button')

  return {
    button,
    top: button.querySelector('.data-age-top')?.textContent,
    main: button.querySelector('.data-age-main')?.textContent,
    name: button.getAttribute('aria-label'),
    onRefresh,
  }
}

describe('DataAge (AS-4.4, FR-022, spec session 2026-11-23)', () => {
  it('says "en direct" alone on a live board, from the first second', () => {
    const age = renderAge(generated)

    expect(age.top).toBeUndefined()
    expect(age.main).toBe('en direct')
    expect(age.name).toBe('en direct, actualiser')
  })

  it('keeps saying "en direct", with no running age, up to 2 min', () => {
    for (const ageMilliseconds of [5 * second, 40 * second, 90 * second + 1, 2 * minute]) {
      const age = renderAge(generated + ageMilliseconds)

      expect(age.top).toBeUndefined()
      expect(age.main).toBe(t('board.live'))
      expect(age.button.textContent).not.toMatch(/\d/)
      cleanup()
    }
  })

  it.each([BoardScreenState.Live, BoardScreenState.EmptyBoard, BoardScreenState.NoStopNearby])(
    'says "en direct" on a %s board, which has fresh data',
    (state) => {
      expect(renderAge(generated + 4 * second, state).main).toBe(t('board.live'))
    },
  )

  it.each([
    BoardScreenState.Loading,
    BoardScreenState.Locating,
    BoardScreenState.Offline,
    BoardScreenState.ProviderUnavailable,
    BoardScreenState.QuotaReached,
    BoardScreenState.ServerError,
  ])('says "à jour", with no age, on a recent %s board, which may not be fresh', (state) => {
    const age = renderAge(generated + 40 * second, state)

    expect(age.top).toBeUndefined()
    expect(age.main).toBe('à jour')
    expect(age.name).toBe('à jour, actualiser')
  })

  it('says "données anciennes" over the age beyond 2 min, named "données anciennes, il y a {age}, actualiser"', () => {
    const age = renderAge(generated + 3 * minute, BoardScreenState.Stale)

    expect(age.top).toBe(t('board.staleShort'))
    expect(age.main).toBe(t('board.ago', { age: t('age.minutes', { n: 3 }) }))
    expect(age.name).toBe('données anciennes, il y a 3\u00A0min, actualiser')
  })

  it('calls data old by its age, also under a failure, and not at 2 min exactly (decision 4, amended)', () => {
    expect(renderAge(generated + 2 * minute + 1, BoardScreenState.Offline).top).toBe(t('board.staleShort'))
    cleanup()
    expect(renderAge(generated + 2 * minute).top).toBeUndefined()
  })

  it('refreshes when tapped', () => {
    const { button, onRefresh } = renderAge(generated + 40 * second)
    fireEvent.click(button)
    expect(onRefresh).toHaveBeenCalledOnce()
  })

  it('is not a live region, so its age is never read out on its own (design correction 1)', () => {
    const { button } = renderAge(generated + 3 * minute, BoardScreenState.Stale)
    expect(button.getAttribute('aria-live')).toBeNull()
    expect(button.closest('[aria-live], [role="status"]')).toBeNull()
  })

  it('marks old data with its disc by its age, under a failure too, and not at 2 min exactly', () => {
    expect(renderAge(generated + 3 * minute, BoardScreenState.Offline).button.classList.contains('data-age-old')).toBe(
      true,
    )
    cleanup()
    expect(renderAge(generated + 10 * second, BoardScreenState.Offline).button.classList.contains('data-age-old')).toBe(
      false,
    )
    cleanup()
    expect(renderAge(generated + 2 * minute).button.classList.contains('data-age-old')).toBe(false)
  })
})

describe('DataAgeFace (002 T114, the face Aide shows as an example)', () => {
  it('draws the same lines as the refresh button of the board, without being a button', () => {
    const now = generated + 3 * minute
    render(<DataAge generatedAt={generatedAt} now={now} state={BoardScreenState.Stale} onRefresh={vi.fn()} />)
    const button = screen.getByRole('button')
    const shownOnBoard = button.innerHTML
    cleanup()

    render(<DataAgeFace reading={dataAgeReadingOf(generatedAt, now, BoardScreenState.Stale)} />)

    expect(document.body.innerHTML).toContain(shownOnBoard)
    expect(screen.queryByRole('button')).toBeNull()
    expect(dataAgeReadingOf(generatedAt, now, BoardScreenState.Stale).kind).toBe(DataAgeKind.Old)
  })
})
