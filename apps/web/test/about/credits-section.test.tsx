import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { CreditsSection } from '../../src/about/credits/credits-section.tsx'
import { licenceGroupsOf, licenceTextTitle } from '../../src/about/credits/licence-groups.ts'
import inventory from '../../src/about/credits/licence-inventory.json'
import { filesOfFont, shippedFonts } from '../../src/about/credits/shipped-fonts.ts'

const licenceFiles = import.meta.glob<string>(
  [
    '../../../../LICENSE',
    '../../src/about/credits/*.txt',
    '../../public/fonts/OFL.txt',
    '../../public/map-glyphs/OFL.txt',
  ],
  { query: '?raw', import: 'default', eager: true },
)
const servedFontFiles = Object.keys(
  import.meta.glob(['../../public/fonts/**/*', '../../public/map-glyphs/**/*'], { query: '?url' }),
).map((path) => path.replace('../../public/', ''))

const insideMapLibre = [
  '@mapbox/point-geometry',
  '@mapbox/tiny-sdf',
  '@mapbox/unitbezier',
  '@mapbox/vector-tile',
  '@maplibre/geojson-vt',
  '@maplibre/maplibre-gl-style-spec',
  '@maplibre/mlt',
  '@maplibre/vt-pbf',
  'bidi-js',
  'earcut',
  'gl-matrix',
  'kdbush',
  'murmurhash-js',
  'pbf',
  'potpack',
  'quickselect',
  'tinyqueue',
  'zustand',
]

function packageLines(title: string): HTMLElement[] {
  const heading = screen.getByRole('heading', { level: 3, name: title })
  const lines: HTMLElement[] = []

  for (let next = heading.nextElementSibling; next !== null && next.tagName !== 'H3'; next = next.nextElementSibling) {
    lines.push(...next.querySelectorAll<HTMLElement>('.about-libraries li'))
  }

  return lines
}

afterEach(() => {
  cleanup()
})

describe('« Licences et crédits » (006 FR-056, FR-056a, SC-013)', () => {
  it('has one heading for the code of the app, the phone, the server, the fonts and the data', () => {
    render(<CreditsSection />)

    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "Le code de l'app",
      'Sur votre téléphone',
      'Sur notre serveur',
      'Polices',
      'Données',
    ])
  })

  it('names every package of the phone with its version and its holders, the 18 packages inside MapLibre among them (D21)', () => {
    render(<CreditsSection />)
    const texts = packageLines('Sur votre téléphone').map((line) => line.textContent)

    expect(texts).toHaveLength(inventory.phone.length)
    for (const { name, version, holders } of inventory.phone) {
      expect(texts).toContain(`${name} ${version}${holders.join('')}`)
    }

    const names = inventory.phone.map(({ name }) => name)
    expect(names).toEqual(expect.arrayContaining(insideMapLibre))
    expect(names).toEqual(
      expect.arrayContaining([
        'preact',
        '@tanstack/query-core',
        'zod',
        'maplibre-gl',
        'workbox-core',
        'workbox-window',
      ]),
    )
  })

  it('names every package of the server with its holders and without its version', () => {
    render(<CreditsSection />)
    const texts = packageLines('Sur notre serveur').map((line) => line.textContent)

    expect(texts).toHaveLength(inventory.server.length)
    for (const entry of inventory.server) {
      expect(texts).toContain(
        `${entry.name}${entry.holders.length === 0 ? 'Ses contributeurs' : entry.holders.join('')}`,
      )
      expect(Object.keys(entry)).not.toContain('version')
    }

    expect(inventory.server.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['fastify', '@fastify/static', 'fast-xml-parser', 'qr', 'zod']),
    )
  })

  it('gives each group of packages the text of its licence, closed at first', () => {
    render(<CreditsSection />)
    const [group] = licenceGroupsOf(inventory.phone)
    const toggle = screen.getByRole('button', { name: /^Texte de la licence MIT \(@maplibre\/mlt et \d+ autres\)$/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.about-licence-text')).toBeNull()

    fireEvent.click(toggle)
    const text = screen.getByRole('region', { name: toggle.textContent })
    expect(text.textContent).toBe(inventory.texts[group?.text ?? -1])
    expect(text.textContent).toMatch(/^Permission is hereby granted, free of charge,/)
    expect(text.getAttribute('tabindex')).toBe('0')

    fireEvent.click(toggle)
    expect(document.querySelector('.about-licence-text')).toBeNull()
  })

  it('has a licence text for every package', () => {
    for (const { name, text } of [...inventory.phone, ...inventory.server]) {
      expect(inventory.texts[text]?.length, name).toBeGreaterThan(200)
    }
  })

  it("keeps MapLibre's own file whole, with the notices of the code it contains", () => {
    const mapLibre = inventory.phone.find(({ name }) => name === 'maplibre-gl')
    const text = inventory.texts[mapLibre?.text ?? -1]

    expect(text).toContain('Copyright (c) 2023, MapLibre contributors')
    expect(text).toContain('Copyright (c) 2020, Mapbox')
    expect(text).toContain('Neither the name of MapLibre GL JS nor the names of its contributors')
  })

  it("shows the AGPL's text, equal to the repository's LICENSE, and the OFL's, equal to the file served beside the fonts", () => {
    render(<CreditsSection />)
    const agpl = licenceFiles['../../../../LICENSE']
    fireEvent.click(screen.getByRole('button', { name: 'Texte de la licence GNU AGPL, version 3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Texte de la licence SIL Open Font License 1.1' }))
    const texts = [...document.querySelectorAll('.about-licence-text')].map((element) => element.textContent)

    expect(agpl).toMatch(/^\s+GNU AFFERO GENERAL PUBLIC LICENSE\n\s+Version 3, 19 November 2007\n/)
    expect(texts).toEqual([agpl, licenceFiles['../../public/fonts/OFL.txt']])
  })

  it('says that the font of the app is a modified Saira, and names the font of the map', () => {
    render(<CreditsSection />)

    expect(screen.getByText(/^Nearby Sans Semi Condensed, version modifiée de Saira Semi Condensed, /)).toBeDefined()
    expect(screen.getByText(/^Noto Sans, © 2022 The Noto Project Authors, /)).toBeDefined()
    expect(licenceFiles['../../public/map-glyphs/OFL.txt']).toMatch(/^Copyright 2022 The Noto Project Authors /)
    expect(licenceFiles['../../public/fonts/OFL.txt']).toMatch(/^Copyright 2020 The Saira Project Authors /)
  })

  it('covers every font and glyph file the app serves', () => {
    const uncovered = servedFontFiles.filter(
      (file) => !file.endsWith('/OFL.txt') && !shippedFonts.some((font) => file.startsWith(filesOfFont(font))),
    )

    expect(servedFontFiles.length).toBeGreaterThan(5)
    expect(uncovered).toEqual([])
  })

  it('names the sources of the data with their terms', () => {
    render(<CreditsSection />)
    const data = within(document.body)

    expect(data.getByText(/opentransportdata\.swiss\/en\/terms-of-use/)).toBeDefined()
    expect(data.getByText(/sous licence ODbL \(openstreetmap\.org\/copyright\)/)).toBeDefined()
    expect(data.getByText('Source : tpg.ch (Transports publics genevois)')).toBeDefined()
  })
})

describe('the groups of « Licences et crédits »', () => {
  const credited = (name: string, text: number, ...licences: string[]) => ({
    name,
    text,
    licences: licences.length === 0 ? ['MIT'] : licences,
    holders: ['Someone'],
  })

  it('puts together the packages that share a text, the largest group first', () => {
    const groups = licenceGroupsOf([credited('a', 0, 'ISC'), credited('b', 1), credited('c', 1)])

    expect(groups.map(({ licence, packages }) => [licence, packages.map(({ name }) => name)])).toEqual([
      ['MIT', ['b', 'c']],
      ['ISC', ['a']],
    ])
  })

  it('names both licences of a text that holds two', () => {
    expect(licenceGroupsOf([credited('a', 0, 'BSD-3-Clause', 'MIT')])[0]?.licence).toBe('BSD-3-Clause et MIT')
  })

  it.each([
    [1, 'Texte de la licence MIT (a)'],
    [2, 'Texte de la licence MIT (a et 1 autre)'],
    [3, 'Texte de la licence MIT (a et 2 autres)'],
  ])('names the text of %i packages « %s »', (count, title) => {
    const packages = ['a', 'b', 'c'].slice(0, count).map((name) => credited(name, 0))

    expect(licenceTextTitle({ licence: 'MIT', text: 0, packages })).toBe(title)
  })
})
