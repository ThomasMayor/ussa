import { describe, expect, it } from 'vitest'
import { cssRuleOf } from '../support/css-rules.ts'

const stylesheets = import.meta.glob<string>(
  ['../../src/styles/activation.css', '../../src/styles/scan.css', '../../src/styles/settings.css'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)

describe('the styles of the activation (006 FR-065)', () => {
  it('turns the ring of a check, and keeps it still with reduced motion', () => {
    const css = Object.values(stylesheets).join('\n')

    expect(cssRuleOf(stylesheets, '.activation-ring')).toMatch(/animation:\s*update-message-turn/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.activation-ring \{\s*animation: none;/)
  })

  it.each(['.activation-field', '.activation-help-toggle', '.settings-row'])(
    'gives %s a target of at least 48 px',
    (selector) => {
      expect(cssRuleOf(stylesheets, selector)).toMatch(/min-height:\s*max\(48px/)
    },
  )

  it('keeps room for the image of the camera, beside the words when the view is wider than high (evaluation rule 28)', () => {
    expect(cssRuleOf(stylesheets, '.scan-layout')).toMatch(/'image' minmax\(160px, 1fr\)/)
    expect(cssRuleOf(stylesheets, '.scan-words')).toMatch(/overflow-y:\s*auto/)
    expect(Object.values(stylesheets).join('\n')).toMatch(
      /@container scan \(orientation: landscape\) \{\s*\.scan-layout \{[^}]*'image words'[^}]*minmax\(160px, 1fr\)/,
    )
  })

  it('sizes the guide on the width and the height of the image (evaluation rule 29)', () => {
    expect(cssRuleOf(stylesheets, '.scan-guide')).toMatch(/width:\s*min\(13em, 62cqw, 80cqh\)/)
  })
})
