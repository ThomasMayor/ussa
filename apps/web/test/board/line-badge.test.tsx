import { type KnownTransportMode, LineTextColour, lineTextColourOf, TransportMode } from '@nearby-departures/core'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { modeLabel } from '../../src/board/mode-label.ts'
import { LineBadge, modeBadgeClasses } from '../../src/board/line-badge.tsx'

const stylesheets = import.meta.glob<string>('../../src/styles/rows.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

afterEach(() => {
  cleanup()
})

function renderBadge(mode: KnownTransportMode, lineCode: string, lineColour?: string): HTMLElement {
  const { container } = render(
    <LineBadge mode={mode} lineCode={lineCode} {...(lineColour === undefined ? {} : { lineColour })} />,
  )
  const badge = container.querySelector<HTMLElement>('.line-badge')
  if (badge === null) {
    throw new Error('No badge rendered')
  }

  return badge
}

function textClassOf(lineColour: string): string {
  return lineTextColourOf(lineColour) === LineTextColour.Black ? 'line-badge-text-black' : 'line-badge-text-white'
}

describe('LineBadge (FR-011a, Round 3 Rules: Line badges, decisions 13, 25 and 42)', () => {
  const colouredLines: [string, KnownTransportMode, string][] = [
    ['#A05909', TransportMode.Bus, '8'],
    ['#FFCD00', TransportMode.Tram, '12'],
    ['#E2001D', TransportMode.Bus, '9'],
  ]
  const modeColours: [KnownTransportMode, string][] = [
    [TransportMode.Bus, 'line-badge-mode-bus'],
    [TransportMode.Tram, 'line-badge-mode-tram'],
    [TransportMode.Train, 'line-badge-mode-train'],
    [TransportMode.Boat, 'line-badge-mode-boat'],
    [TransportMode.CableTransport, 'line-badge-mode-cable'],
  ]
  const shapes: [KnownTransportMode, string][] = [
    [TransportMode.Bus, 'line-badge-round'],
    [TransportMode.Boat, 'line-badge-round'],
    [TransportMode.Tram, 'line-badge-rounded'],
    [TransportMode.CableTransport, 'line-badge-rounded'],
    [TransportMode.Train, 'line-badge-square'],
  ]

  it.each(colouredLines)(
    'fills the badge with the line colour %s only, through a custom property, with the black or white text of core',
    (colour, mode, code) => {
      const badge = renderBadge(mode, code, colour)

      expect(badge.style.getPropertyValue('--line-fill')).toBe(colour)
      expect(badge.classList.contains('line-badge-coloured')).toBe(true)
      expect(badge.classList.contains(textClassOf(colour))).toBe(true)
      expect([...badge.classList].filter((name) => name.startsWith('line-badge-mode-'))).toEqual([])
    },
  )

  it('picks black text on a light line colour and white text on a dark one', () => {
    expect(renderBadge(TransportMode.Tram, '12', '#FFCD00').classList.contains('line-badge-text-black')).toBe(true)
    cleanup()
    expect(renderBadge(TransportMode.Bus, '11', '#82419E').classList.contains('line-badge-text-white')).toBe(true)
  })

  it.each(modeColours)('takes the %s mode colour without a line colour', (mode, modeClass) => {
    const badge = renderBadge(mode, '8')

    expect(badge.classList.contains(modeClass)).toBe(true)
    expect(badge.classList.contains('line-badge-coloured')).toBe(false)
    expect(badge.style.getPropertyValue('--line-fill')).toBe('')
  })

  it.each(shapes)('gives a %s badge its mode shape, %s, with a line colour or without', (mode, shapeClass) => {
    expect(renderBadge(mode, '8').classList.contains(shapeClass)).toBe(true)
    cleanup()
    expect(renderBadge(mode, '8', '#A05909').classList.contains(shapeClass)).toBe(true)
  })

  it('keeps the mode icon in every badge, hidden from screen readers', () => {
    for (const lineColour of [undefined, '#A05909']) {
      const badge = renderBadge(TransportMode.Bus, '8', lineColour)
      expect(badge.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      cleanup()
    }
  })

  it('is named "{Mode} {code}", never by its colour', () => {
    const badge = renderBadge(TransportMode.Bus, '8', '#A05909')

    expect(badge.textContent).toBe(`${modeLabel(TransportMode.Bus)} 8`)
    expect(badge.querySelector('.line-code')?.textContent).toBe('8')
    expect(badge.getAttribute('aria-label')).toBeNull()
  })

  it.each([
    ['12', 'line-code'],
    ['IC1', 'line-code line-code-wide'],
    ['TGV', 'line-code line-code-wide'],
    ['IR15', 'line-code line-code-long'],
    ['NA123', 'line-code line-code-long'],
  ])('sizes the code %s to fit the badge (%s)', (code, codeClasses) => {
    expect(renderBadge(TransportMode.Train, code).querySelector('.line-code')?.className).toBe(codeClasses)
  })

  it.each(shapes)(
    'gives the stop-group chips of %s the same shape and colour classes, from one rule',
    (mode, shapeClass) => {
      expect(modeBadgeClasses(mode).split(' ')).toEqual([
        shapeClass,
        modeColours.find(([chipMode]) => chipMode === mode)?.[1],
      ])
    },
  )

  it('draws no edge, ring or shadow on any badge (decision 25)', () => {
    const css = Object.values(stylesheets).join('\n')
    const badgeRules = [...css.matchAll(/([^{}]*\.line-badge[^{}]*)\{([^}]*)\}/g)]

    expect(badgeRules.length).toBeGreaterThan(0)
    for (const [, selector, body] of badgeRules) {
      expect(body, selector).not.toMatch(/(^|;)\s*(border(?!-radius)(-[a-z]+)*|outline(-[a-z]+)*|box-shadow)\s*:/)
    }
  })
})
