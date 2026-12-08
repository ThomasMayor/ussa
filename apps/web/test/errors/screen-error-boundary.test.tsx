import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { useEffect } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { heldAfterATryMilliseconds, ScreenErrorBoundary } from '../../src/errors/screen-error-boundary.tsx'
import { t } from '../../src/i18n/t.ts'
import { FocusMark, focusMarkOf } from '../../src/ui/dom-marks.ts'

const app = t('app.name')
const onHomePage = vi.fn<() => void>()
const onReload = vi.fn<() => void>()
const reported = vi.fn<(error: unknown) => void>()
const fetched = vi.fn<typeof fetch>()
const kept = { favourites: 'kept' }
let failing = true

function Fragile({ name }: { name: string }) {
  if (failing) {
    throw new Error('a secret technical text')
  }

  return (
    <p tabIndex={-1} {...focusMarkOf(FocusMark.Title)}>
      {name}
    </p>
  )
}

function FragileOnceShown() {
  useEffect(() => {
    if (failing) {
      throw new Error('a secret technical text')
    }
  })

  return <p className="shown-first" />
}

function bounded(place: string, offersHomePage = true) {
  return (
    <ScreenErrorBoundary place={place} onHomePage={offersHomePage ? onHomePage : undefined} onReload={onReload}>
      <Fragile name={place} />
    </ScreenErrorBoundary>
  )
}

function actions(): (string | null)[] {
  return [...document.querySelectorAll('.state-action')].map((action) => action.textContent)
}

function tapOn(name: string): void {
  const action = screen.getByRole('button', { name })
  action.focus()
  fireEvent.click(action)
}

beforeEach(() => {
  failing = true
  vi.stubGlobal('fetch', fetched)
  vi.stubGlobal('reportError', reported)
  window.localStorage.setItem('kept', JSON.stringify(kept))
})

afterEach(() => {
  cleanup()
  expect(fetched).not.toHaveBeenCalled()
  expect(window.localStorage.getItem('kept')).toBe(JSON.stringify(kept))
  window.localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('a screen that cannot be drawn (006 T086, US8, FR-046 to FR-050)', () => {
  it('shows a screen that can be drawn, and nothing else', () => {
    failing = false
    render(bounded('board'))

    expect(screen.getByText('board')).toBeDefined()
    expect(document.querySelector('.state-card')).toBeNull()
  })

  it('says that the app met a problem, in plain words, with the focus on its title', () => {
    render(bounded('board'))
    const title = screen.getByRole('heading', { level: 1, name: `${app} a rencontré un problème` })

    expect(document.activeElement).toBe(title)
    expect(document.querySelector('.state-text')?.textContent).toBe("Cet écran n'a pas pu s'afficher.")
    expect(document.querySelector('.state-tone-warn')).not.toBeNull()
    expect(document.body.textContent).not.toContain('technical')
    expect(document.body.textContent).not.toMatch(/intact|favoris|pluie|météo/i)
    expect(actions()).toEqual([t('state.action.retry'), t('start.title')])
    expect(reported).toHaveBeenCalledWith(new Error('a secret technical text'))
  })

  it('catches a failure that comes just after the drawing', async () => {
    render(
      <ScreenErrorBoundary place="board" onHomePage={onHomePage} onReload={onReload}>
        <FragileOnceShown />
      </ScreenErrorBoundary>,
    )

    expect(await screen.findByText("Cet écran n'a pas pu s'afficher.")).toBeDefined()
  })

  it('draws the screen again at « Réessayer »', () => {
    render(bounded('board'))
    failing = false
    tapOn(t('state.action.retry'))

    expect(document.activeElement).toBe(screen.getByText('board'))
  })

  it('drops « Réessayer » after a second failure, and keeps two ways out', () => {
    render(bounded('board'))
    tapOn(t('state.action.retry'))

    expect(document.querySelector('.state-text')?.textContent).toBe('Le problème persiste.')
    expect(actions()).toEqual([t('start.title'), t('state.action.reload')])
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))

    tapOn(t('start.title'))
    expect(onHomePage).toHaveBeenCalledTimes(1)
    tapOn(t('state.action.reload'))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('leaves the display with the screen that failed, and offers « Réessayer » again on another one', () => {
    const rendered = render(bounded('board'))
    tapOn(t('state.action.retry'))
    failing = false
    rendered.rerender(bounded('start'))
    expect(screen.getByText('start')).toBeDefined()

    failing = true
    rendered.rerender(bounded('help'))
    expect(actions()).toEqual([t('state.action.retry'), t('start.title')])
  })

  it('offers the reload where there is no Page d’accueil', () => {
    render(bounded('activation', false))

    expect(actions()).toEqual([t('state.action.retry'), t('state.action.reload')])
  })

  it('offers « Réessayer » again when the screen had held for a while after a try (M1)', () => {
    vi.useFakeTimers()
    const rendered = render(bounded('board'))
    failing = false
    tapOn(t('state.action.retry'))
    vi.advanceTimersByTime(heldAfterATryMilliseconds)
    failing = true
    rendered.rerender(bounded('board'))
    vi.useRealTimers()

    expect(actions()).toEqual([t('state.action.retry'), t('start.title')])
  })

  it('leaves the focus where it is when something covers the screen that fails (I1)', () => {
    const menu = document.createElement('button')
    document.body.append(menu)
    menu.focus()
    render(
      <ScreenErrorBoundary place="board" covered onHomePage={onHomePage} onReload={onReload}>
        <Fragile name="board" />
      </ScreenErrorBoundary>,
    )

    expect(document.activeElement).toBe(menu)
    menu.remove()
  })
})
