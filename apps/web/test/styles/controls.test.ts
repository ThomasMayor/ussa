import { describe, expect, it } from 'vitest'
import { cssRuleOf } from '../support/css-rules.ts'

const stylesheets = import.meta.glob<string>(
  [
    '../../src/styles/menu.css',
    '../../src/styles/favourites.css',
    '../../src/styles/help.css',
    '../../src/styles/settings.css',
    '../../src/styles/rows.css',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)

describe("the controls changed after the owner's hand test of 002 (2026-11-29)", () => {
  it('marks the current menu entry with a pill in the button colours, without a leading bar', () => {
    const rule = cssRuleOf(stylesheets, '.app-menu-entry-current')

    expect(rule).toMatch(/background:\s*var\(--btn\)/)
    expect(rule).toMatch(/color:\s*var\(--onbtn\)/)
    expect(rule).not.toMatch(/box-shadow|border/)
    expect(cssRuleOf(stylesheets, '.app-menu-entry-current:focus-visible')).toMatch(/outline-offset:\s*0\.12em/)
  })

  it('gives the spacer of a missing Monter or Descendre the size of the button it stands for', () => {
    const control = cssRuleOf(stylesheets, '.favourite-edit-control')
    const spacer = cssRuleOf(stylesheets, '.favourite-edit-spacer')

    for (const size of ['width', 'height']) {
      const sizeOf = new RegExp(`(^|\\n)\\s*${size}:\\s*([^;]+);`)
      expect(sizeOf.exec(spacer)?.[2], size).toBe(sizeOf.exec(control)?.[2])
    }
  })

  it('draws « Arrêts autour de moi » as a primary button and the search beside it as an outlined one', () => {
    expect(cssRuleOf(stylesheets, '.start-choice')).toMatch(/background:\s*var\(--btn\)/)
    expect(cssRuleOf(stylesheets, '.start-choice')).toMatch(/min-height:\s*max\(48px/)
    expect(cssRuleOf(stylesheets, '.start-choice-search')).toMatch(/border-color:\s*var\(--ink2\)/)
    expect(cssRuleOf(stylesheets, '.start-choice-search')).toMatch(/background:\s*transparent/)
  })

  it('lays the live examples of Aide out at the width of the screen, and keeps them and the signs of the map legend still, without motion (Review J, owner choice; 003 T079)', () => {
    const live = cssRuleOf(stylesheets, '.help-example-live')

    expect(live).toMatch(/margin-inline:\s*0;/)
    expect(live).toMatch(/padding-inline:\s*0;/)
    expect(live).toMatch(/border-inline:\s*0;/)
    expect(cssRuleOf(stylesheets, '.help-example-view')).not.toMatch(/container/)
    const still =
      /\.help-example-view,\s*\.help-example-view \*,\s*\.help-samples \.help-sample-marker \*\s*\{([^}]*)\}/.exec(
        Object.values(stylesheets).join('\n'),
      )?.[1]
    expect(still).toMatch(/transition:\s*none/)
    expect(still).toMatch(/animation:\s*none/)
  })

  it('gives the badge of a hidden line in Paramètres the size of a board badge', () => {
    const sizeOf = /--badge-size:\s*([^;]+);/

    expect(sizeOf.exec(cssRuleOf(stylesheets, '.hidden-line-badge'))?.[1]).toBe(
      sizeOf.exec(cssRuleOf(stylesheets, '.way-out'))?.[1],
    )
  })
})
