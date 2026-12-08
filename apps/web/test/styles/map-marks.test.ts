import { describe, expect, it } from 'vitest'
import { contrastRatio, rgbOf } from '../support/colour.ts'
import { cssRuleOf } from '../support/css-rules.ts'

const stylesheets = import.meta.glob<string>(['../../src/styles/map.css', '../../src/styles/map-marks.css'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const entry = import.meta.glob<string>('../../src/main.tsx', { query: '?raw', import: 'default', eager: true })
const loadedInOrder = ['../../src/styles/map.css', '../../src/styles/map-marks.css']
const css = loadedInOrder.map((path) => stylesheets[path] ?? '').join('\n')

const base = Object.values(
  import.meta.glob<string>('../../src/styles/base.css', { query: '?raw', import: 'default', eager: true }),
).join('\n')

function themesOf(token: string, source = css): [string, string] {
  const [, light, dark] = new RegExp(`--${token}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\);`).exec(source) ?? []

  if (light === undefined || dark === undefined) {
    throw new Error(`No light and dark value for --${token}`)
  }

  return [light, dark]
}

const mapLand: [string, string] = themesOf('mapland')

describe('the signs of the map (owner, hand test of 2026-12-02)', () => {
  it('draws a stop in navy blue in both themes, its letter and its ring in cream', () => {
    expect(themesOf('mapstop')).toEqual(['#10306b', '#1d3f8f'])
    expect(themesOf('onmapstop')).toEqual(['#fbf6ec', '#f6f1e7'])

    const square = cssRuleOf(stylesheets, '.map-square')
    expect(square).toMatch(/background:\s*var\(--mapstop\)/)
    expect(square).toMatch(/\n\s*color:\s*var\(--onmapstop\)/)
    expect(square).toMatch(/box-shadow:\s*0 0 0 0\.09em var\(--onmapstop\)/)
  })

  it('keeps the second edge of a stacked stop in the same navy, between two cream rings', () => {
    expect(cssRuleOf(stylesheets, '.map-square-stacked').replace(/\s+/g, ' ')).toContain(
      'box-shadow: 0 0 0 0.09em var(--onmapstop), 0.25em -0.25em 0 -0.02em var(--mapstop), 0.25em -0.25em 0 0.07em var(--onmapstop);',
    )
  })

  it('draws the position in the navy of the stops with its own cream, and its lines in what reads on the land (006 FR-026)', () => {
    expect(themesOf('me')).toEqual(themesOf('mapstop'))
    expect(themesOf('onme')).toEqual(['#fbf6ec', '#f6f1e7'])
    expect(themesOf('meline')).toEqual(['#10306b', '#f6f1e7'])
    expect(cssRuleOf(stylesheets, '.map-rider-disc')).toMatch(/fill:\s*var\(--me\);\s*stroke:\s*var\(--onme\)/)
    expect(cssRuleOf(stylesheets, '.map-rider-centre')).toMatch(/fill:\s*var\(--onme\)/)
    expect(cssRuleOf(stylesheets, '.map-rider-heading path')).toMatch(/fill:\s*var\(--me\);\s*stroke:\s*var\(--onme\)/)
    expect(cssRuleOf(stylesheets, '.map-last-known-ring')).toMatch(/stroke:\s*var\(--meline\)/)
    expect(cssRuleOf(stylesheets, '.map-last-known-ring')).toMatch(/stroke-dasharray:\s*4\.6 3\.45/)
    expect(cssRuleOf(stylesheets, '.map-rider-accuracy')).toMatch(/border:\s*0\.09em solid var\(--meline\)/)

    for (const theme of [0, 1] as const) {
      const land = rgbOf(mapLand[theme])
      const disc = contrastRatio(rgbOf(themesOf('me')[theme]), land)
      const ring = contrastRatio(rgbOf(themesOf('onme')[theme]), land)
      expect(Math.max(disc, ring), `marker, theme ${String(theme)}`).toBeGreaterThan(3)
      expect(
        contrastRatio(rgbOf(themesOf('onme')[theme]), rgbOf(themesOf('me')[theme])),
        `centre, theme ${String(theme)}`,
      ).toBeGreaterThan(7)
      expect(contrastRatio(rgbOf(themesOf('meline')[theme]), land), `line, theme ${String(theme)}`).toBeGreaterThan(3)
    }
  })

  it('shows the follow mode by a round lamp of 70 % in its square, in the colours of a button (006 FR-028)', () => {
    const lamp = cssRuleOf(stylesheets, '.map-return-lamp')

    expect(lamp).toMatch(/width:\s*70%;\s*height:\s*70%/)
    expect(lamp).toMatch(/border-radius:\s*50%;\s*background:\s*var\(--btn\);\s*color:\s*var\(--onbtn\)/)
    expect(lamp).not.toMatch(/animation|transition/)
  })

  it('reads in both themes: the letter on its square and the ring on the land', () => {
    const squares = themesOf('mapstop')
    const letters = themesOf('onmapstop')

    for (const theme of [0, 1] as const) {
      expect(
        contrastRatio(rgbOf(letters[theme]), rgbOf(squares[theme])),
        `letter, theme ${String(theme)}`,
      ).toBeGreaterThan(7)
    }

    expect(contrastRatio(rgbOf(squares[0]), rgbOf(mapLand[0])), 'light square on the land').toBeGreaterThan(3)
    expect(contrastRatio(rgbOf(squares[1]), rgbOf(mapLand[1])), 'dark square on the land').toBeLessThan(3)
    expect(contrastRatio(rgbOf(letters[1]), rgbOf(mapLand[1])), 'dark ring on the land').toBeGreaterThan(3)
  })

  it('shows a pressed stop in the colour of the header, where cream letters stay readable in both themes', () => {
    const header = themesOf('band', base)
    const letters = themesOf('onmapstop')

    expect(cssRuleOf(stylesheets, '.map-marker-pressed')).toMatch(/background:\s*var\(--band\)/)

    for (const theme of [0, 1] as const) {
      expect(
        contrastRatio(rgbOf(letters[theme]), rgbOf(header[theme])),
        `pressed, theme ${String(theme)}`,
      ).toBeGreaterThan(7)
    }
  })

  it("draws the reticle in the colour of its button, « Départs autour d'ici »", () => {
    expect(cssRuleOf(stylesheets, '.map-candidate-ring')).toMatch(/stroke:\s*var\(--btn\)/)
    expect(cssRuleOf(stylesheets, '.map-pill')).toMatch(/background:\s*var\(--btn\)/)
    expect(cssRuleOf(stylesheets, '.map-candidate-halo')).toMatch(/stroke:\s*var\(--bg\)/)
  })
})

describe('the two stylesheets of the map, in the order the app loads them', () => {
  it('reads them as the app does: the map first, then its signs', () => {
    const imports = Object.values(entry).join('\n')

    expect(stylesheets['../../src/styles/map.css']).toContain('.map-panel {')
    expect(stylesheets['../../src/styles/map-marks.css']).toContain('.map-square {')
    expect(imports.indexOf("import './styles/map-marks.css'")).toBeGreaterThan(
      imports.indexOf("import './styles/map.css'"),
    )
  })

  it('stops the turn of the heading when the phone asks for less motion, after the rule that gives it (001 FR-035)', () => {
    const moving = css.indexOf('.map-rider-heading {\n  position: absolute;')
    const still =
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.map-rider-heading \{\s*transition: none;\s*\}\s*\}/.exec(css)

    expect(cssRuleOf(stylesheets, '.map-rider-heading')).toMatch(/transition:\s*transform 0\.2s ease-out/)
    expect(moving).toBeGreaterThan(-1)
    expect(still?.index ?? -1).toBeGreaterThan(moving)
  })
})

describe('the arrival of the reticle and of its button (owner, hand test of 2026-12-02)', () => {
  it('fades the reticle in while it grows from 80 %, in 180 ms', () => {
    expect(cssRuleOf(stylesheets, '.map-aim-mark .map-candidate')).toMatch(
      /animation:\s*map-aim-in 180ms ease-out both/,
    )
    expect(css.replace(/\s+/g, ' ')).toContain('@keyframes map-aim-in { from { opacity: 0; transform: scale(0.8); } }')
  })

  it('fades the button in while it rises, in 180 ms, and never while it is away', () => {
    expect(cssRuleOf(stylesheets, '.map-pill')).toMatch(/animation:\s*map-pill-in 180ms ease-out both/)
    expect(css.replace(/\s+/g, ' ')).toContain(
      '@keyframes map-pill-in { from { opacity: 0; transform: translateY(0.4em); } }',
    )
    expect(cssRuleOf(stylesheets, '.map-pill-away')).toMatch(/animation:\s*none/)
    expect(css.indexOf('.map-pill-away {')).toBeGreaterThan(css.indexOf('.map-pill {'))
  })

  it('lets both leave by the reverse way, in 180 ms, and only after they were shown', () => {
    const flat = css.replace(/\s+/g, ' ')

    expect(cssRuleOf(stylesheets, '.map-aim-mark-away .map-candidate')).toMatch(
      /visibility:\s*hidden;\s*animation:\s*map-aim-out 180ms ease-in both/,
    )
    expect(flat).toContain(
      '@keyframes map-aim-out { from { opacity: 1; transform: scale(1); visibility: visible; } to { opacity: 0; transform: scale(0.8); visibility: hidden; } }',
    )
    expect(cssRuleOf(stylesheets, '.map-pill-left')).toMatch(/animation:\s*map-pill-out 180ms ease-in both/)
    expect(flat).toContain(
      '@keyframes map-pill-out { from { opacity: 1; transform: translateY(0); visibility: visible; } to { opacity: 0; transform: translateY(0.4em); visibility: hidden; } }',
    )
    expect(cssRuleOf(stylesheets, '.map-pill-away')).toMatch(/pointer-events:\s*none/)
    expect(css.indexOf('.map-pill-left {')).toBeGreaterThan(css.indexOf('.map-pill-away {'))
    expect(css.indexOf('.map-aim-mark-away .map-candidate {')).toBeGreaterThan(
      css.indexOf('.map-aim-mark .map-candidate {'),
    )
  })

  it('shows both at once when the phone asks for less motion', () => {
    const reduced =
      /@media \(prefers-reduced-motion: reduce\) \{\s*([^{}]+)\{\s*animation: none;\s*\}/.exec(css)?.[1] ?? ''

    expect(reduced).toContain('.map-aim-mark .map-candidate')
    expect(reduced).toMatch(/\.map-pill\s*$/)
    expect(css.indexOf('@media (prefers-reduced-motion: reduce)')).toBeGreaterThan(css.indexOf('.map-pill-left {'))
  })
})
