import { describe, expect, it } from 'vitest'
import operatorColours from '../../../../docs/research/data-operator-colours.json' with { type: 'json' }
import tpgLineColours from '../../../../docs/research/data-tpg-line-colours.json' with { type: 'json' }
import { ciede2000, ColourVision, composite, contrastRatio, type Rgb, rgbOf, simulated } from '../support/colour.ts'

const stylesheets = import.meta.glob<string>('../../src/styles/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

enum Theme {
  Light = 'light',
  Dark = 'dark',
}

const themes = [Theme.Light, Theme.Dark]

const expectedTokens = {
  bg: ['#fbf6ec', '#05161d'],
  surface: ['#f2eadb', '#0c252e'],
  band: ['#00586a', '#003540'],
  onband: ['#fefaf1', '#f6f1e7'],
  ink: ['#041d2a', '#f6f1e7'],
  ink2: ['#16556a', '#88d3db'],
  rule: ['#e1dacb', '#1d3740'],
  grey: ['#666666', '#9c9c9c'],
  live: ['#006836', '#52e492'],
  warn: ['#b12a13', '#ff9670'],
  hero: ['#bfeff4', '#004753'],
  onhero: ['#003645', '#bdf8f8'],
  gate: ['#f3dab2', '#473418'],
  ongate: ['#593301', '#f7dba1'],
  warnbg: ['#fbe3da', '#4a1a0e'],
  onwarnbg: ['#7a1c0b', '#ffc9b5'],
  btn: ['#00586a', '#bdf8f8'],
  onbtn: ['#fefaf1', '#05161d'],
  mark: ['#00586a', '#f3dab2'],
  bus: ['#0073a1', '#80c8ee'],
  tram: ['#7b4247', '#e7acaf'],
  train: ['#7b5100', '#e6bd77'],
  boat: ['#4d68dc', '#c595ff'],
  cable: ['#4f5687', '#99accb'],
  onmode: ['#ffffff', '#05161d'],
  focus: ['#041d2a', '#f7dba1'],
} as const

type Token = keyof typeof expectedTokens

const tokenNames: readonly Token[] = [
  'bg',
  'surface',
  'band',
  'onband',
  'ink',
  'ink2',
  'rule',
  'grey',
  'live',
  'warn',
  'hero',
  'onhero',
  'gate',
  'ongate',
  'warnbg',
  'onwarnbg',
  'btn',
  'onbtn',
  'mark',
  'bus',
  'tram',
  'train',
  'boat',
  'cable',
  'onmode',
  'focus',
]

const modeTokens = ['bus', 'tram', 'train', 'boat', 'cable'] as const satisfies readonly Token[]

const textPairs: readonly (readonly [Token, Token])[] = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink2', 'bg'],
  ['ink2', 'surface'],
  ['grey', 'bg'],
  ['grey', 'surface'],
  ['live', 'bg'],
  ['live', 'surface'],
  ['warn', 'bg'],
  ['warn', 'surface'],
  ['onband', 'band'],
  ['band', 'onband'],
  ['onhero', 'hero'],
  ['ongate', 'gate'],
  ['onwarnbg', 'warnbg'],
  ['onbtn', 'btn'],
  ...modeTokens.map((mode) => ['onmode', mode] as const),
]

const nonTextPairs: readonly (readonly [Token, Token])[] = [
  ['btn', 'bg'],
  ['mark', 'bg'],
  ['mark', 'surface'],
  ['focus', 'bg'],
  ['focus', 'surface'],
  ['onband', 'band'],
  ...modeTokens.flatMap((mode) => [[mode, 'bg'] as const, [mode, 'surface'] as const]),
]

const acceptedDarkBandFills: readonly (readonly [Token, Token])[] = [
  ['gate', 'ongate'],
  ['hero', 'onhero'],
]

const neverOnLightBand: readonly Token[] = [
  ...modeTokens,
  'ongate',
  'onhero',
  'onwarnbg',
  'btn',
  'ink',
  'ink2',
  'grey',
  'live',
  'warn',
  'focus',
]

const nearestReferenceFloor: Record<
  Theme,
  Record<(typeof modeTokens)[number], { references: readonly [number, number, number]; grey: number }>
> = {
  [Theme.Light]: {
    bus: { references: [6.4, 6.6, 7.1], grey: 19.7 },
    tram: { references: [13.2, 14.7, 15.7], grey: 21.4 },
    train: { references: [9.8, 10.3, 11.3], grey: 23.6 },
    boat: { references: [10.2, 10.8, 11.1], grey: 27.2 },
    cable: { references: [10.4, 10.7, 11], grey: 19.1 },
  },
  [Theme.Dark]: {
    bus: { references: [10, 10.9, 14.1], grey: 20.9 },
    tram: { references: [7.4, 9, 19.5], grey: 20.9 },
    train: { references: [10.8, 11.9, 12], grey: 24 },
    boat: { references: [19.9, 22.1, 25.4], grey: 26.1 },
    cable: { references: [15.9, 16.6, 16.7], grey: 13.5 },
  },
}

const simulatedDistanceFloor: Record<Theme, Record<ColourVision, Record<string, number>>> = {
  [Theme.Light]: {
    [ColourVision.Protan]: {
      'bus/tram': 25.7,
      'bus/train': 44.9,
      'bus/boat': 9.9,
      'bus/cable': 8.6,
      'tram/train': 19.9,
      'tram/boat': 34,
      'tram/cable': 21.8,
      'train/boat': 55.6,
      'train/cable': 43.1,
      'boat/cable': 15,
      'bus/grey': 18.4,
      'tram/grey': 9.8,
      'train/grey': 23,
      'boat/grey': 26.8,
      'cable/grey': 17.8,
    },
    [ColourVision.Deutan]: {
      'bus/tram': 31.2,
      'bus/train': 47.3,
      'bus/boat': 7.8,
      'bus/cable': 5.9,
      'tram/train': 15.6,
      'tram/boat': 39,
      'tram/cable': 28.4,
      'train/boat': 56.7,
      'train/cable': 44.4,
      'boat/cable': 12.8,
      'bus/grey': 19.9,
      'tram/grey': 10.2,
      'train/grey': 22.8,
      'boat/grey': 26.7,
      'cable/grey': 18.5,
    },
    [ColourVision.Tritan]: {
      'bus/tram': 55.4,
      'bus/train': 44.5,
      'bus/boat': 6.9,
      'bus/cable': 14,
      'tram/train': 4.3,
      'tram/boat': 54,
      'tram/cable': 37.7,
      'train/boat': 51.6,
      'train/cable': 37.9,
      'boat/cable': 14.3,
      'bus/grey': 21.6,
      'tram/grey': 23.5,
      'train/grey': 21.8,
      'boat/grey': 21.4,
      'cable/grey': 13,
    },
  },
  [Theme.Dark]: {
    [ColourVision.Protan]: {
      'bus/tram': 19.3,
      'bus/train': 39.7,
      'bus/boat': 12.1,
      'bus/cable': 7.1,
      'tram/train': 19,
      'tram/boat': 26.9,
      'tram/cable': 16,
      'train/boat': 49.6,
      'train/cable': 36.6,
      'boat/cable': 12.1,
      'bus/grey': 19.2,
      'tram/grey': 7.6,
      'train/grey': 23.2,
      'boat/grey': 23.4,
      'cable/grey': 13.6,
    },
    [ColourVision.Deutan]: {
      'bus/tram': 27,
      'bus/train': 42.9,
      'bus/boat': 7.1,
      'bus/cable': 6.6,
      'tram/train': 15.1,
      'tram/boat': 32.8,
      'tram/cable': 23.2,
      'train/boat': 49.8,
      'train/cable': 38.6,
      'boat/cable': 10.3,
      'bus/grey': 19.5,
      'tram/grey': 12.5,
      'train/grey': 24.5,
      'boat/grey': 23,
      'cable/grey': 13.9,
    },
    [ColourVision.Tritan]: {
      'bus/tram': 59.2,
      'bus/train': 45,
      'bus/boat': 39.9,
      'bus/cable': 13.1,
      'tram/train': 4.6,
      'tram/boat': 15.4,
      'tram/cable': 38,
      'train/boat': 17.1,
      'train/cable': 36.4,
      'boat/cable': 27.4,
      'bus/grey': 25.2,
      'tram/grey': 23.2,
      'train/grey': 22.9,
      'boat/grey': 14.6,
      'cable/grey': 14.1,
    },
  },
}

function stylesheet(name: string): string {
  const content = stylesheets[`../../src/styles/${name}`]
  if (content === undefined) {
    throw new Error(`No stylesheet ${name}`)
  }

  return content
}

function declaredTokens(): Map<string, readonly [string, string]> {
  const tokens = new Map<string, readonly [string, string]>()
  for (const match of stylesheet('base.css').matchAll(
    /--([a-z0-9]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi,
  )) {
    tokens.set(match[1] ?? '', [match[2]?.toLowerCase() ?? '', match[3]?.toLowerCase() ?? ''])
  }

  return tokens
}

function colourOf(token: Token, theme: Theme): Rgb {
  return rgbOf(expectedTokens[token][theme === Theme.Light ? 0 : 1])
}

function trackOver(theme: Theme): Rgb {
  const match = /--track:\s*rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)/.exec(stylesheet('base.css'))
  if (match === null) {
    throw new Error('No --track token')
  }

  return composite([255, 255, 255], Number(match[1]), colourOf('band', theme))
}

interface Rule {
  selector: string
  declarations: { property: string; value: string }[]
}

function rulesOf(css: string): Rule[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').trim(),
    declarations: (match[2] ?? '')
      .split(';')
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration.includes(':'))
      .map((declaration) => {
        const separator = declaration.indexOf(':')

        return { property: declaration.slice(0, separator).trim(), value: declaration.slice(separator + 1).trim() }
      }),
  }))
}

const allRules = Object.values(stylesheets).flatMap(rulesOf)

function uses(value: string, token: Token): boolean {
  return value.includes(`var(--${token})`)
}

const paintingProperty = /^(color|fill|stroke|border(-[a-z-]+)?|outline(-color)?|box-shadow|text-decoration(-color)?)$/

const references = [
  ...new Set([
    ...Object.values(tpgLineColours.lines).map(({ background }) => background.toUpperCase()),
    ...Object.values(operatorColours.references).flatMap((list) => list.map(({ colour }) => colour.toUpperCase())),
  ]),
].map(rgbOf)

describe('colour tokens of the redesign (T131, Round 3, owner decisions 14, 20, 30 and 39)', () => {
  it('declares the 25 tokens of Round 3 and the symbol’s own (006) with their light and dark values, and the switch track', () => {
    expect(Object.fromEntries(declaredTokens())).toEqual(expectedTokens)
    expect([...tokenNames].sort()).toEqual(Object.keys(expectedTokens).sort())
    expect(contrastRatio(colourOf('onband', Theme.Light), trackOver(Theme.Light))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(colourOf('onband', Theme.Dark), trackOver(Theme.Dark))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(themes)('keeps every text pair at 4.5:1 or more in %s (FR-033)', (theme) => {
    for (const [ink, fill] of textPairs) {
      expect(contrastRatio(colourOf(ink, theme), colourOf(fill, theme)), `${ink} on ${fill}`).toBeGreaterThanOrEqual(
        4.5,
      )
    }
  })

  it.each(themes)('keeps every non-text pair at 3:1 or more in %s', (theme) => {
    for (const [mark, fill] of nonTextPairs) {
      expect(contrastRatio(colourOf(mark, theme), colourOf(fill, theme)), `${mark} on ${fill}`).toBeGreaterThanOrEqual(
        3,
      )
    }
  })

  it('accepts the dark band fills under 3:1 only because their content carries them (decision 39)', () => {
    for (const [fill, content] of acceptedDarkBandFills) {
      expect(contrastRatio(colourOf(fill, Theme.Dark), colourOf('band', Theme.Dark)), fill).toBeLessThan(3)
      expect(contrastRatio(colourOf(content, Theme.Dark), colourOf(fill, Theme.Dark)), content).toBeGreaterThanOrEqual(
        4.5,
      )
    }
  })

  it('names the tokens that are too faint for the light band, and no rule paints them on it', () => {
    for (const token of neverOnLightBand) {
      expect(contrastRatio(colourOf(token, Theme.Light), colourOf('band', Theme.Light)), token).toBeLessThan(4.5)
    }

    const onBand = allRules.filter(({ declarations }) =>
      declarations.some(({ property, value }) => /^background(-color)?$/.test(property) && uses(value, 'band')),
    )
    for (const { selector, declarations } of onBand) {
      for (const { property, value } of declarations) {
        if (paintingProperty.test(property)) {
          expect(
            neverOnLightBand.filter((token) => uses(value, token)),
            `${selector} ${property}`,
          ).toEqual([])
        }
      }
    }
  })

  it('uses grey only for text and for the inset ring of the timetabled pill', () => {
    for (const { selector, declarations } of allRules) {
      for (const { property, value } of declarations) {
        if (uses(value, 'grey') && property !== 'color') {
          const greyLayers = value.split(/,(?![^(]*\))/).filter((layer) => uses(layer, 'grey'))
          expect(property, selector).toBe('box-shadow')
          expect(selector, property).toContain('timetabled')
          expect(
            greyLayers.every((layer) => layer.includes('inset')),
            selector,
          ).toBe(true)
        }
      }
    }
  })

  it('never puts grey on a fill where it falls under 4.5:1', () => {
    const unsafeFills = tokenNames.filter((fill) =>
      themes.some((theme) => contrastRatio(colourOf('grey', theme), colourOf(fill, theme)) < 4.5),
    )
    expect(unsafeFills).toEqual(expect.arrayContaining(['hero', 'gate']))
    for (const { selector, declarations } of allRules) {
      const fill = declarations.find(({ property }) => /^background(-color)?$/.test(property))
      const text = declarations.find(({ property }) => property === 'color')
      if (fill !== undefined && text !== undefined && uses(text.value, 'grey')) {
        expect(
          unsafeFills.filter((token) => uses(fill.value, token)),
          selector,
        ).toEqual([])
      }
    }
  })

  it('never uses the cable colour as text (decision 30)', () => {
    for (const { selector, declarations } of allRules) {
      for (const { property, value } of declarations) {
        expect(property === 'color' && uses(value, 'cable'), selector).toBe(false)
      }
    }
  })

  it.each(themes)('keeps each mode colour as far from the operator colours and from grey as Round 3 in %s', (theme) => {
    for (const mode of modeTokens) {
      const colour = colourOf(mode, theme)
      const nearest = references
        .map((reference) => ciede2000(colour, reference))
        .sort((first, second) => first - second)
      nearestReferenceFloor[theme][mode].references.forEach((floor, rank) => {
        expect(nearest[rank], `${mode}, reference ${String(rank + 1)}`).toBeGreaterThanOrEqual(floor)
      })
      expect(ciede2000(colour, colourOf('grey', theme)), `${mode} to grey`).toBeGreaterThanOrEqual(
        nearestReferenceFloor[theme][mode].grey,
      )
    }
  })

  it.each(themes)('keeps the mode colours apart under colour-vision deficiency in %s (decision 7)', (theme) => {
    const colours = modeTokens.map((mode): [string, Rgb] => [mode, colourOf(mode, theme)])
    for (const vision of [ColourVision.Protan, ColourVision.Deutan, ColourVision.Tritan]) {
      const floors = simulatedDistanceFloor[theme][vision]
      const pairs: [string, Rgb, Rgb][] = [
        ...colours.flatMap(([first, firstColour], index) =>
          colours
            .slice(index + 1)
            .map(([second, secondColour]): [string, Rgb, Rgb] => [`${first}/${second}`, firstColour, secondColour]),
        ),
        ...colours.map(([mode, colour]): [string, Rgb, Rgb] => [`${mode}/grey`, colour, colourOf('grey', theme)]),
      ]
      for (const [name, first, second] of pairs) {
        expect(
          ciede2000(simulated(first, vision), simulated(second, vision)),
          `${vision} ${name}`,
        ).toBeGreaterThanOrEqual(floors[name] ?? Number.POSITIVE_INFINITY)
      }
    }
  })
})
