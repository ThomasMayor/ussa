import { describe, expect, it } from 'vitest'
import { cssRuleOf } from '../support/css-rules.ts'

const stylesheets = import.meta.glob<string>(
  ['../../src/styles/update.css', '../../src/styles/menu.css', '../../src/styles/help.css'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)
const css = stylesheets['../../src/styles/update.css'] ?? ''

describe('004 the update band (design evaluation rules 1 to 9)', () => {
  it('sits at the bottom left of the app, clear of the map control, above the open menu, letting taps through', () => {
    const band = cssRuleOf(stylesheets, '.update-message')
    const menu = cssRuleOf(stylesheets, '.app-menu')

    expect(band).toMatch(/position:\s*absolute;/)
    expect(band).toMatch(/left:\s*calc\(0\.75em \+ var\(--inset-left\)\);/)
    expect(band).toMatch(/bottom:\s*calc\(0\.75em \+ var\(--inset-bottom\)\);/)
    expect(band).toMatch(/max-width:\s*calc\(100% - 5\.5em - var\(--inset-left\) - var\(--inset-right\)\);/)
    expect(band).toMatch(/pointer-events:\s*none;/)
    expect(Number(/z-index:\s*(\d+)/.exec(band)?.[1])).toBeGreaterThan(Number(/z-index:\s*(\d+)/.exec(menu)?.[1]))
  })

  it('is drawn in --ink with --bg text, wrapping its sentence, never cutting it', () => {
    const band = cssRuleOf(stylesheets, '.update-message')

    expect(band).toMatch(/background:\s*var\(--ink\);/)
    expect(band).toMatch(/color:\s*var\(--bg\);/)
    expect(band).toMatch(/min-height:\s*3em;/)
    expect(band).not.toMatch(/--warn|white-space:\s*nowrap|text-overflow|overflow:\s*hidden/)
    expect(cssRuleOf(stylesheets, '.update-message-text')).toMatch(/overflow-wrap:\s*anywhere;/)
  })

  it('turns a ring in its own colour once every 0.9 seconds', () => {
    const sign = cssRuleOf(stylesheets, '.update-message-sign')

    expect(sign).toMatch(/border-top-color:\s*currentColor;/)
    expect(sign).toMatch(/border-radius:\s*50%;/)
    expect(sign).toMatch(/animation:\s*update-message-turn 0\.9s linear infinite;/)
  })

  it('comes in rising in 160 ms and leaves fading in 120 ms', () => {
    expect(cssRuleOf(stylesheets, '.update-message')).toMatch(/animation:\s*update-message-in 0\.16s ease-out;/)
    expect(cssRuleOf(stylesheets, '.update-message-leaving')).toMatch(
      /animation:\s*update-message-out 0\.12s ease-in forwards;/,
    )
  })

  it('keeps the ring still and the band without motion when the phone asks for less motion', () => {
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{\s*([^{}]+)\{\s*animation: none;\s*\}/.exec(css)

    expect(reduced?.[1]).toContain('.update-message-sign')
    expect(reduced?.[1]).toContain('.update-message-leaving')
    expect(reduced?.[1]).toMatch(/\.update-message,/)
  })
})

describe('004 the update band in Aide (design evaluation rule 15)', () => {
  it('stands in the flow of its example, still, its ring still too', () => {
    const inExample = cssRuleOf(stylesheets, '.help-example-view > .update-message')

    expect(inExample).toMatch(/position:\s*static;/)
    expect(inExample).toMatch(/animation:\s*none;/)
    expect(cssRuleOf(stylesheets, '.help-example-view > .update-message > .update-message-sign')).toMatch(
      /animation:\s*none;/,
    )
  })
})
