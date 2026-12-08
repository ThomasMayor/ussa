import { describe, expect, it } from 'vitest'
import { cssRuleOf } from '../support/css-rules.ts'

const stylesheets = import.meta.glob<string>(['../../src/styles/base.css', '../../src/styles/layout.css'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('the width of the app (006 FR-034, FR-034a, design evaluation rules 11 to 13)', () => {
  it('is the one of the window, in which every screen measures itself', () => {
    const rule = cssRuleOf(stylesheets, '#root')

    expect(rule).toMatch(/container:\s*screen \/ size/)
    expect(rule).not.toMatch(/max-width/)
  })

  it('keeps rows and lines of text to 32em, and gives the map half the screen, 36em at most, once the departures have 25em', () => {
    expect(cssRuleOf(stylesheets, ':root')).toMatch(/--reading-width:\s*32em/)
    expect(cssRuleOf(stylesheets, ':root')).toMatch(
      /--map-pane:\s*min\(50%, 36em, 100% - 25em - var\(--inset-right\)\)/,
    )
  })

  it('has two columns of rows from 22em each, and a third and a fourth only from 25em each', () => {
    const css = stylesheets['../../src/styles/layout.css'] ?? ''
    const columns = [...css.matchAll(/@container list \(width >= (\d+)em\)[^@]*?repeat\((\d)/g)]

    expect(columns.map(([, width, count]) => [Number(width), Number(count)])).toEqual([
      [2 * 22, 2],
      [3 * 25, 3],
      [4 * 25, 4],
    ])
  })
})
