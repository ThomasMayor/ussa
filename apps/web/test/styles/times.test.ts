import { describe, expect, it } from 'vitest'

const stylesheets = import.meta.glob<string>('../../src/styles/times.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

interface Rule {
  selector: string
  body: string
}

const rules: Rule[] = [
  ...Object.values(stylesheets)
    .join('\n')
    .matchAll(/([^{}]+)\{([^}]*)\}/g),
].map((match) => ({
  selector: (match[1] ?? '').trim(),
  body: match[2] ?? '',
}))

describe('times styles (Round 3: Fonts and figures, Colours)', () => {
  it('draws every minute sign in the system font with an explicit weight, which no other rule undoes', () => {
    const signRules = rules.filter(({ selector }) => selector.includes('.minute-sign'))
    const base = signRules.find(({ selector }) => selector === '.minute-sign')

    expect(base?.body).toMatch(/font-family:\s*system-ui,\s*sans-serif/)
    expect(base?.body).toMatch(/font-weight:\s*\d{3}/)
    for (const { selector, body } of signRules.filter((rule) => rule !== base)) {
      expect(body, selector).not.toMatch(/(^|;)\s*(font|font-family|font-weight)\s*:/)
    }
  })

  it('keeps a cancelled time in its warn colour even without real time: the timetabled grey leaves it out', () => {
    const greyTimes = rules.filter(
      ({ selector, body }) =>
        selector.includes('departure-token-timetabled') &&
        /(time|\.minute-sign)$/.test(selector) &&
        /(^|;)\s*color:\s*var\(--grey\)/.test(body),
    )

    expect(greyTimes.length).toBeGreaterThan(0)
    for (const { selector } of greyTimes) {
      expect(selector).toContain(':not(.departure-token-cancelled)')
    }
  })
})
