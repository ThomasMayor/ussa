import { BoardScreenState, SearchRadius } from '@nearby-departures/core'
import { cleanup, render, screen, within } from '@testing-library/preact'
import { cssRuleOf } from '../support/css-rules.ts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { numberText } from '../../src/i18n/number.ts'
import { t } from '../../src/i18n/t.ts'
import { LoadingStep, type StateMessage, stateMessageOf, StateIcon, StateTone } from '../../src/states/state-copy.ts'
import { type StateAction, StateCard, StateMessageScreen } from '../../src/states/state-message.tsx'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'

const stylesheets = import.meta.glob<string>('../../src/styles/states.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const message: StateMessage = {
  icon: StateIcon.Pin,
  tone: StateTone.Sand,
  title: t('state.noFix.title'),
  text: t('state.noFix.text'),
  more: t('state.noFix.more'),
}

afterEach(() => {
  cleanup()
})

function card(): HTMLElement {
  const found = document.querySelector<HTMLElement>('.state-card')
  if (found === null) {
    throw new Error('No state card box')
  }

  return found
}

function ruleOf(selector: string): string {
  return cssRuleOf(stylesheets, selector)
}

describe('StateCard: the title, text and more of a state (Round 3, prototype state card)', () => {
  it('shows the title as the one h1, focusable by script, then the text and the more', () => {
    render(<StateCard message={message} />)

    expect(screen.getAllByRole('heading')).toEqual([screen.getByRole('heading', { level: 1, name: message.title })])
    expect(screen.getByRole('heading').getAttribute('tabindex')).toBe('-1')
    expect(screen.getByRole('heading').matches(focusMarkSelector(FocusMark.Title))).toBe(true)
    expect(card().querySelector('.state-text')?.textContent).toBe(message.text)
    expect(card().querySelector('.state-more')?.textContent).toBe(message.more)
  })

  it('makes the title an h2 under the stop name of a stop board, which is the h1', () => {
    render(<StateCard message={message} titledByHeader />)

    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: message.title })).toBeDefined()
  })

  it('leaves the more out when the state has none', () => {
    render(<StateCard message={{ icon: message.icon, tone: message.tone, title: message.title, text: message.text }} />)

    expect(card().querySelector('.state-more')).toBeNull()
  })

  it('draws the icon in a disc beside the title, hidden from screen readers', () => {
    render(<StateCard message={message} />)
    const disc = card().querySelector('.state-head .state-icon-disc')

    expect(disc?.getAttribute('aria-hidden')).toBe('true')
    expect(disc?.querySelector('svg')).not.toBeNull()
    expect(disc?.nextElementSibling).toBe(screen.getByRole('heading'))
  })

  it.each([
    [StateTone.Brand, 'state-tone-brand', '--band', '--onband'],
    [StateTone.Quiet, 'state-tone-quiet', '--hero', '--onhero'],
    [StateTone.Sand, 'state-tone-sand', '--gate', '--ongate'],
    [StateTone.Warn, 'state-tone-warn', '--warnbg', '--onwarnbg'],
  ])('paints the %s card box with its own colour pair (prototype tones)', (tone, className, fill, ink) => {
    render(<StateCard message={{ ...message, tone }} />)

    expect(card().classList.contains(className)).toBe(true)
    expect(ruleOf(`.${className}`)).toMatch(new RegExp(`background:\\s*var\\(${fill}\\)`))
    expect(ruleOf(`.${className}`)).toMatch(new RegExp(`(^|[^-])color:\\s*var\\(${ink}\\)`))
  })
})

describe('StateCard actions (Round 3, prototype state card)', () => {
  const retry = vi.fn<() => void>()
  const search = vi.fn<() => void>()
  const actions: StateAction[] = [
    { label: t('state.action.retry'), primary: true, onClick: retry },
    { label: t('search.placeholder'), primary: false, opensSearch: true, onClick: search },
  ]

  it('puts the actions below the card box, in their order, the first one primary', () => {
    render(<StateCard message={message} actions={actions} />)
    const buttons = within(document.querySelector<HTMLElement>('.state-actions') ?? document.body).getAllByRole(
      'button',
    )

    expect(buttons.map((button) => button.textContent)).toEqual([t('state.action.retry'), t('search.placeholder')])
    expect(buttons.map((button) => button.classList.contains('state-action-primary'))).toEqual([true, false])
    expect(card().contains(buttons[0] ?? null)).toBe(false)
  })

  it('marks the action that opens the search, so that Retour can give it the focus back', () => {
    render(<StateCard message={message} actions={actions} />)

    expect(
      screen.getByRole('button', { name: t('search.placeholder') }).matches(focusMarkSelector(FocusMark.StateSearch)),
    ).toBe(true)
    expect(
      screen.getByRole('button', { name: t('state.action.retry') }).matches(focusMarkSelector(FocusMark.StateSearch)),
    ).toBe(false)
  })

  it('keeps an action target at least 48 px high, through its em size', () => {
    expect(ruleOf('.state-action')).toMatch(/min-height:\s*max\(48px,\s*2\.83em\)/)
  })
})

describe('LoadingSteps: where the first open stands (Round 3, Components)', () => {
  function steps(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('.loading-step')]
  }

  function spoken(step: HTMLElement): string | null | undefined {
    return step.querySelector('.visually-hidden')?.textContent
  }

  const position = t('state.step.position')
  const departures = t('state.step.departures')

  it('says the position is being found and the departures come next', () => {
    render(<StateCard message={{ ...message, tone: StateTone.Quiet, currentStep: LoadingStep.Position }} />)

    expect(steps().map(spoken)).toEqual([
      t('state.step.current', { step: position }),
      t('state.step.pending', { step: departures }),
    ])
    expect(steps().map((step) => step.className)).toEqual([
      'loading-step loading-step-current',
      'loading-step loading-step-pending',
    ])
  })

  it('says the position is found and the departures are loading', () => {
    render(<StateCard message={{ ...message, tone: StateTone.Quiet, currentStep: LoadingStep.Departures }} />)

    expect(steps().map(spoken)).toEqual([
      t('state.step.done', { step: position }),
      t('state.step.current', { step: departures }),
    ])
    expect(steps().map((step) => step.className)).toEqual([
      'loading-step loading-step-done',
      'loading-step loading-step-current',
    ])
  })

  it('shows each step name, hidden from screen readers, which hear the spoken label instead', () => {
    render(<StateCard message={{ ...message, currentStep: LoadingStep.Departures }} />)

    expect(
      steps().map((step) => {
        const label = step.querySelector('.loading-step-label')

        return [label?.textContent, label?.getAttribute('aria-hidden')]
      }),
    ).toEqual([
      [position, 'true'],
      [departures, 'true'],
    ])
    expect(steps().every((step) => step.querySelector('svg')?.getAttribute('aria-hidden') === 'true')).toBe(true)
  })

  it('puts the steps in the card box, between the title and the text', () => {
    render(<StateCard message={{ ...message, currentStep: LoadingStep.Position }} />)
    const stepsBox = card().querySelector('.loading-steps')

    expect(stepsBox?.previousElementSibling?.classList.contains('state-head')).toBe(true)
    expect(stepsBox?.nextElementSibling?.classList.contains('state-text')).toBe(true)
  })

  it('shows no steps on a card without a step', () => {
    render(<StateCard message={message} />)

    expect(document.querySelector('.loading-steps')).toBeNull()
  })

  it('gives the steps of the first open to the locating and loading cards of the nearby board only', () => {
    expect(stateMessageOf(BoardScreenState.Locating, undefined)?.currentStep).toBe(LoadingStep.Position)
    expect(stateMessageOf(BoardScreenState.Loading, undefined)?.currentStep).toBe(LoadingStep.Departures)
    expect(stateMessageOf(BoardScreenState.Stale, undefined)?.currentStep).toBeUndefined()
  })
})

describe('the loading placeholders (prototype skeleton, FR-035)', () => {
  it('shows four placeholder rows on a loading card, hidden from screen readers, after the card and its actions', () => {
    render(<StateCard message={{ ...message, tone: StateTone.Quiet, showsPlaceholders: true }} />)
    const placeholders = document.querySelector('.state-message > .state-ways > .loading-placeholders')

    expect(placeholders?.getAttribute('aria-hidden')).toBe('true')
    expect(placeholders?.querySelectorAll('.loading-placeholder')).toHaveLength(4)
    expect(card().contains(placeholders ?? null)).toBe(false)
  })

  it('shows none on the other cards', () => {
    render(<StateCard message={message} />)

    expect(document.querySelector('.loading-placeholders')).toBeNull()
  })

  it('shimmers through CSS keyframes, and stays still when the system asks for reduced motion, with no blanket rule', () => {
    const css = Object.values(stylesheets).join('\n')
    const reduced = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''

    expect(css).toMatch(/@keyframes loading-shimmer\s*\{/)
    expect(ruleOf('.loading-placeholder')).toMatch(/animation:\s*loading-shimmer/)
    expect(reduced).toMatch(/\.loading-placeholder\s*\{\s*animation:\s*none;?\s*\}/)
    expect(reduced).not.toMatch(/(^|\s)\*\s*\{/)
    expect(css).not.toMatch(/transition/)
  })
})

describe('RadiusRings: the area searched when no stop is nearby (Round 3, Components)', () => {
  function rings(): HTMLElement {
    const found = document.querySelector<HTMLElement>('.radius-rings')
    if (found === null) {
      throw new Error('No rings')
    }

    return found
  }

  function ringClasses(): string[] {
    return [...rings().querySelectorAll('.radius-ring')].map((ring) => ring.className)
  }

  it('is hidden from screen readers, whose title says the radius', () => {
    render(<StateCard message={{ ...message, searchedRadius: SearchRadius.Nearby }} />)

    expect(rings().getAttribute('aria-hidden')).toBe('true')
    expect(card().contains(rings())).toBe(true)
  })

  it('labels the three radii, with a no-break space before the unit and numberText', () => {
    render(<StateCard message={{ ...message, searchedRadius: SearchRadius.Nearby }} />)

    expect([...rings().querySelectorAll('.radius-ring-label')].map((label) => label.textContent)).toEqual([
      t('state.noStopNearby.ring', { radius: numberText(300) }),
      t('state.noStopNearby.ring', { radius: numberText(600) }),
      t('state.noStopNearby.ring', { radius: numberText(1000) }),
    ])
    expect(t('state.noStopNearby.ring', { radius: numberText(1000) })).toBe('1 000 m')
  })

  it('draws the rings searched as solid, the searched one filled, and the wider ones dashed', () => {
    render(<StateCard message={{ ...message, searchedRadius: SearchRadius.Wider }} />)

    expect(ringClasses()).toEqual(['radius-ring', 'radius-ring radius-ring-current', 'radius-ring radius-ring-beyond'])
    expect(rings().querySelector('.radius-rings-centre')).not.toBeNull()
  })

  it('fills the widest ring once the whole area is searched', () => {
    render(<StateCard message={{ ...message, searchedRadius: SearchRadius.Widest }} />)

    expect(ringClasses()).toEqual(['radius-ring', 'radius-ring', 'radius-ring radius-ring-current'])
  })

  it('fills the current ring with the sand colour, and dashes the wider rings through a mask', () => {
    expect(ruleOf('.radius-ring-current')).toMatch(/radial-gradient\([^;]*var\(--gate\)/)
    expect(ruleOf('.radius-ring-beyond')).toMatch(/mask:\s*repeating-conic-gradient/)
    expect(ruleOf('.radius-ring')).not.toMatch(/mask/)
  })

  it('draws each ring on a layer the size of its box, so no ring box covers the title or the actions (axe bgOverlap)', () => {
    expect(ruleOf('.radius-ring')).toMatch(/(^|\s)inset:\s*0;/)
    expect(ruleOf('.radius-rings')).toMatch(/overflow:\s*hidden/)
    expect(ruleOf('.radius-ring-label')).toMatch(/background:\s*var\(--bg\)/)
  })

  it('draws the rings again after the actions, for the narrow layout below 20em that shows them there only (prototype stRingsOut, decision 29)', () => {
    render(
      <StateCard
        message={{ ...message, searchedRadius: SearchRadius.Nearby }}
        actions={[{ label: t('state.action.retry'), primary: true, onClick: () => undefined }]}
      />,
    )
    const copies = [...document.querySelectorAll<HTMLElement>('.radius-rings')]

    expect(copies.map((copy) => copy.className)).toEqual([
      'radius-rings radius-rings-in-card',
      'radius-rings radius-rings-after-actions',
    ])
    expect(copies.every((copy) => copy.getAttribute('aria-hidden') === 'true')).toBe(true)
    expect(card().contains(copies[0] ?? null)).toBe(true)
    expect(copies[1]?.previousElementSibling?.classList.contains('state-actions')).toBe(true)
    expect(ruleOf('.radius-rings-after-actions')).toMatch(/display:\s*none/)
  })

  it('draws no rings on a card without a searched radius', () => {
    render(<StateCard message={message} />)

    expect(document.querySelector('.radius-rings')).toBeNull()
  })
})

describe('StateMessageScreen: the activation screen (handoff §2, Round 1 note 10)', () => {
  const activation = stateMessageOf(BoardScreenState.NotActivated, undefined)

  it('shows the brand header with the app name, then the card titled "Activation requise"', () => {
    if (activation === undefined) {
      throw new Error('No activation message')
    }

    render(<StateMessageScreen message={activation} />)
    const brand = document.querySelector('main.board > header.board-header.brand-header')

    expect(brand?.querySelector('.brand-name')?.textContent).toBe(t('app.name'))
    expect(screen.getAllByRole('heading')).toEqual([
      screen.getByRole('heading', { level: 1, name: t('state.notActivated.title') }),
    ])
    expect(card().classList.contains('state-tone-brand')).toBe(true)
    expect(card().querySelector('.state-more')).toBeNull()
  })

  it('shows what it is given under the card, in the same scroller', () => {
    if (activation === undefined) {
      throw new Error('No activation message')
    }

    render(
      <StateMessageScreen message={activation}>
        <p className="under-the-card" />
      </StateMessageScreen>,
    )

    expect(card().nextElementSibling?.firstElementChild?.classList.contains('under-the-card')).toBe(true)
  })
})
