import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  chosenLicence,
  licenceInventoryOf,
  licencesInText,
  licencePartsOf,
  packageFolderOf,
  packageOfVirtualModule,
  packagesInSourceMap,
  type ShippedPackage,
  workboxPackagesIn,
} from './licence-inventory.ts'

const mitFile = readFileSync(join(import.meta.dirname, 'standard-licences', 'mit.txt'), 'utf8')
const mit = mitFile.trim()
const apache = 'Apache License\nVersion 2.0, January 2004\n\nTERMS AND CONDITIONS'
const isc =
  'Permission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted, provided that the above\ncopyright notice appear in all copies.'
const bsd2 = 'Redistribution and use in source and binary forms, with or without\nmodification, are permitted.'
const bsd = `${bsd2}\nThe names may not be used to endorse or\npromote products derived from this software.`

interface Described {
  license?: string
  version?: string
  author?: string | { name: string }
  files?: Record<string, string>
  readme?: string
}

function shippedPackage(
  name: string,
  { license = 'MIT', version = '1.0.0', author, files = {}, readme }: Described,
): ShippedPackage {
  return {
    manifest: { name, version, license, author },
    licenceFiles: Object.entries(files).map(([file, text]) => ({ name: file, text })),
    readme,
  }
}

function onThePhone(...phone: ShippedPackage[]) {
  return licenceInventoryOf({ phone, server: [] }, { MIT: mitFile })
}

describe('the origin of what the build contains (006 contracts/licence-inventory.md)', () => {
  it('maps a module to the folder of its innermost package, scoped or not, with or without a query', () => {
    const store = '/app/node_modules/.pnpm'

    expect(packageFolderOf(`${store}/zod@4.6.7/node_modules/zod/v4/mini/index.js`)).toBe(
      `${store}/zod@4.6.7/node_modules/zod`,
    )
    expect(packageFolderOf(`${store}/@tanstack+query-core@5/node_modules/@tanstack/query-core/query.js?v=1`)).toBe(
      `${store}/@tanstack+query-core@5/node_modules/@tanstack/query-core`,
    )
    expect(packageFolderOf('/app/apps/web/src/main.tsx')).toBeUndefined()
  })

  it('names the package a known virtual module comes from, and refuses an unknown one', () => {
    expect(packageOfVirtualModule('\0vite/preload-helper.js')).toBe('vite')
    expect(packageOfVirtualModule('/@vite-plugin-pwa/virtual:pwa-register')).toBe('vite-plugin-pwa')
    expect(() => packageOfVirtualModule('\0another/helper.js')).toThrow('unknown origin')
  })

  it('expands a prebuilt package from the sources of its map, each inner package once', () => {
    expect(
      packagesInSourceMap([
        '../src/ui/map.ts',
        '../node_modules/pbf/index.js',
        '../node_modules/@mapbox/vector-tile/index.js',
        '../node_modules/@mapbox/vector-tile/lib/layer.js',
        '../node_modules/outer/node_modules/inner/index.js',
      ]),
    ).toEqual(['@mapbox/vector-tile', 'inner', 'pbf'])
  })

  it("reads the worker's Workbox modules from their markers", () => {
    expect(
      workboxPackagesIn([
        'self["workbox:core:7.4.0"]&&_();self["workbox:precaching:7.4.0"]&&_()',
        'self["workbox:core:7.4.0"]&&_();self["workbox:navigation-preload:7.4.0"]&&_()',
      ]),
    ).toEqual(['workbox-core', 'workbox-navigation-preload', 'workbox-precaching'])
  })
})

describe('the licence taken (006 contracts/licence-inventory.md)', () => {
  it.each([
    ['MIT', 'MIT'],
    ['(MIT OR Apache-2.0)', 'MIT'],
    ['Apache-2.0 OR MIT', 'MIT'],
    ['BSD-3-Clause OR ISC', 'ISC'],
    ['Apache-2.0 OR BSD-2-Clause', 'BSD-2-Clause'],
    ['BlueOak-1.0.0', 'BlueOak-1.0.0'],
  ])('takes from %s the licence %s', (license, chosen) => {
    expect(chosenLicence({ name: 'some', license })).toBe(chosen)
  })

  it.each(['GPL-3.0-only', 'OFL-1.1', 'MIT AND GPL-2.0-only', 'SEE LICENSE IN LICENSE', undefined])(
    'refuses %s, naming the package',
    (license) => {
      expect(() => chosenLicence({ name: 'some-package', license })).toThrow('some-package')
    },
  )

  it('reads the file named for the licence taken', () => {
    const { phone, texts } = onThePhone(
      shippedPackage('qr', {
        license: '(MIT OR Apache-2.0)',
        files: { LICENSE: apache, 'LICENSE-MIT': `The MIT License (MIT)\n\nCopyright (c) 2023 Paul Miller\n\n${mit}` },
      }),
    )

    expect(phone[0]).toMatchObject({ licences: ['MIT'], holders: ['Copyright (c) 2023 Paul Miller'] })
    expect(texts).toEqual([mit])
  })

  it('reads, in a file that holds both licences, the part of the one taken', () => {
    const own = `MIT License\n\nCopyright (c) 2024 MapLibre contributors\n\n${mit}`
    const other = `${apache}\n\nCopyright 2024 MapLibre contributors`
    const { phone, texts } = onThePhone(
      shippedPackage('mlt', {
        license: 'MIT OR Apache-2.0',
        files: { 'LICENSE.txt': `===== MIT License =====\n${own}\n\n===== Apache License 2.0 =====\n${other}\n` },
      }),
    )

    expect(phone[0]?.holders).toEqual(['Copyright (c) 2024 MapLibre contributors'])
    expect(texts).toEqual([mit])
  })

  it("leaves out the licences of what a build tool's own package bundles", () => {
    const own = `# MIT License\n\nCopyright (c) 2019-present, VoidZero Inc.\n\n${mit}`
    const { texts } = onThePhone(
      shippedPackage('vite', {
        files: { 'LICENSE.md': `${own}\n\n# Licenses of bundled dependencies\nCopyright (c) 2015 Another` },
      }),
    )

    expect(texts).toEqual([mit])
  })

  it('refuses files that are all named for another licence', () => {
    expect(() => onThePhone(shippedPackage('odd', { files: { 'LICENSE-APACHE': apache } }))).toThrow('odd')
  })
})

describe('the holders and the text of a licence file (006 contracts/licence-inventory.md)', () => {
  it('takes every notice line before the permission, and the text after them', () => {
    const notices = [
      'Original code Copyright Julian Gruber',
      'Port to TypeScript Copyright Isaac Z. Schlueter',
      'All rights reserved.',
    ]

    expect(licencePartsOf(`MIT License\n\n${notices.join('\n\n')}\n\n${mit}\n`)).toEqual({ notices, text: mit })
  })

  it("does not take the licence's title for a notice when it comes after them", () => {
    expect(licencePartsOf(`Copyright (c) 2021 Jason Johnston\n\nMIT License\n\n${mit}`)).toEqual({
      notices: ['Copyright (c) 2021 Jason Johnston'],
      text: mit,
    })
  })

  it('reads a file written with Windows line ends', () => {
    const { phone, texts } = onThePhone(
      shippedPackage('windows', { files: { LICENSE: `Copyright (c) 2020 Someone\r\n\r\n${mit}` } }),
    )

    expect(phone[0]?.holders).toEqual(['Copyright (c) 2020 Someone'])
    expect(texts).toEqual([mit])
  })

  it('keeps whole a file that holds the notices of several works', () => {
    const composite = `Copyright (c) 2023, MapLibre contributors\n\n${bsd}\n\n-----\n\nCopyright (c) 2020, Mapbox\n\n${bsd}`

    expect(licencePartsOf(composite)).toEqual({
      notices: ['Copyright (c) 2023, MapLibre contributors', 'Copyright (c) 2020, Mapbox'],
      text: composite,
    })
  })

  it('keeps whole a file that says something before its first notice', () => {
    const file = `MIT License\n\nPortions of this software come from another work.\n\nCopyright (c) 2020 Someone\n\n${mit}`

    expect(licencePartsOf(file)).toEqual({ notices: ['Copyright (c) 2020 Someone'], text: file })
  })

  it.each([
    'MIT License',
    '(The MIT License)',
    'The MIT License (MIT)',
    '(MIT)',
    'BSD-2-Clause',
    'ISC License',
    '# MIT License',
  ])('leaves out the title « %s »', (title) => {
    expect(licencePartsOf(`${title}\n\nCopyright (c) 2020 Someone\n\n${mit}`).text).toBe(mit)
  })

  it('never takes a sentence about copyright for a notice', () => {
    const sentences =
      '## Copyright\n\nEach contributor licenses you its copyright in it.\n\nCopyright Holder means the owner.'

    expect(licencePartsOf(sentences).notices).toEqual([])
    expect(licencePartsOf(mit).notices).toEqual([])
  })

  it.each<[string, Described, string[]]>([
    ['no licence file', { author: 'Gary Court <gary@example.org> (https://example.org)' }, ['Gary Court']],
    ['an author written as an object', { author: { name: 'Gary Court' } }, ['Gary Court']],
    [
      'a notice that holds only a year',
      {
        author: 'Amit Gupta (https://example.org)',
        files: { LICENSE: `MIT License\n\nCopyright (c) 2024\n\n${mit}` },
      },
      ['Copyright (c) 2024 Amit Gupta'],
    ],
  ])('takes the holder from the manifest with %s', (_case, described, holders) => {
    const { phone, texts } = onThePhone(shippedPackage('murmurhash-js', described))

    expect(phone[0]?.holders).toEqual(holders)
    expect(texts).toEqual([mit])
  })

  it('leaves the holder empty for the one package known to name none', () => {
    const { phone } = onThePhone(shippedPackage('@isaacs/nonrecursive-glob-match', { author: '' }))

    expect(phone[0]?.holders).toEqual([])
  })

  it('takes the notice of the README when there is no licence file, with the standard text', () => {
    const readme = `# Murmur\n\n## License (MIT)\n\nCopyright (c) 2011 Gary Court\n\n${mit}`
    const { phone, texts } = onThePhone(shippedPackage('murmurhash-js', { author: 'Gary Court', readme }))

    expect(phone[0]?.holders).toEqual(['Copyright (c) 2011 Gary Court'])
    expect(texts).toEqual([mit])
  })

  it('takes the author when the README has no notice, and never the README of a package with a licence file', () => {
    const { phone } = onThePhone(
      shippedPackage('a', { author: 'Someone', readme: '# A\n\n## License\n\nMIT' }),
      shippedPackage('b', {
        readme: 'Copyright (c) 2001 Another',
        files: { LICENSE: `Copyright (c) 2020 Someone\n\n${mit}` },
      }),
    )

    expect(phone.map(({ holders }) => holders)).toEqual([['Someone'], ['Copyright (c) 2020 Someone']])
  })

  it('refuses a package whose holder is named nowhere, or whose licence has neither file nor standard text', () => {
    expect(() => onThePhone(shippedPackage('nobody', {}))).toThrow('nobody')
    expect(() => onThePhone(shippedPackage('no-text', { license: 'ISC', author: 'Someone' }))).toThrow('no-text')
  })
})

describe('the licences really in a text (006 contracts/licence-inventory.md)', () => {
  it.each([
    ['MIT', mit, ['MIT']],
    ['ISC', isc, ['ISC']],
    ['BSD with two clauses', bsd2, ['BSD-2-Clause']],
    ['BSD with the endorsement clause, whatever its wrapping', bsd, ['BSD-3-Clause']],
    ['two BSD licences, the first without the clause', `${bsd2}\n\n${bsd}`, ['BSD-2-Clause', 'BSD-3-Clause']],
    ['MIT then ISC', `${mit}\n\n-----\n\n${isc}`, ['MIT', 'ISC']],
    ['the same licence twice', `${bsd}\n\n${mit}\n\n${bsd}`, ['BSD-3-Clause', 'MIT']],
    ['Blue Oak', '# Blue Oak Model License\n\nVersion 1.0.0', ['BlueOak-1.0.0']],
    ['Apache', apache, ['Apache-2.0']],
    ['an unknown text', 'Do what you want.', []],
  ])('reads %s', (_case, text, licences) => {
    expect(licencesInText(text)).toEqual(licences)
  })

  it('labels a package with what its text says, not with what its manifest declares', () => {
    const { phone } = onThePhone(
      shippedPackage('style-spec', { license: 'ISC', files: { LICENSE: `Copyright (c) 2020, Mapbox\n\n${bsd}` } }),
    )

    expect(phone[0]?.licences).toEqual(['BSD-3-Clause'])
  })

  it.each([
    ['a text under the GPL', 'GNU GENERAL PUBLIC LICENSE\nVersion 3'],
    ['a text that adds the LGPL to the MIT licence', `${mit}\n\nGNU Lesser General Public License`],
    ['a text that adds the MPL', `${mit}\n\nMozilla Public License Version 2.0`],
    ['a text it does not recognise', 'Do what you want.'],
  ])('refuses %s in a package that declares the MIT licence', (_case, text) => {
    const declared = shippedPackage('some-package', { files: { LICENSE: `Copyright (c) 2020 Someone\n\n${text}` } })

    expect(() => onThePhone(declared)).toThrow('some-package')
  })
})

describe('the inventory (006 data-model Licence inventory)', () => {
  const preact = shippedPackage('preact', {
    version: '10.29.8',
    files: { LICENSE: `The MIT License (MIT)\n\nCopyright (c) 2015-present Jason Miller\n\n${mit}` },
  })
  const rewrapped = mit.replaceAll('"', "'").replaceAll('\n', ' ')
  const cookie = shippedPackage('cookie', {
    version: '2.0.2',
    files: { LICENSE: `(The MIT License)\n\nCopyright (c) 2015 Douglas Christopher Wilson\n\n${rewrapped}` },
  })
  const maplibre = shippedPackage('maplibre-gl', {
    license: 'BSD-3-Clause',
    files: { 'LICENSE.txt': `Copyright (c) 2023, MapLibre contributors\n\n${bsd}` },
  })

  it('keeps each text once, whatever its wrapping and quotes, and sorts the packages by name', () => {
    const inventory = licenceInventoryOf({ phone: [preact, maplibre], server: [cookie] }, {})

    expect(inventory.texts).toEqual([mit, bsd])
    expect(inventory.phone.map(({ name, text }) => [name, text])).toEqual([
      ['maplibre-gl', 1],
      ['preact', 0],
    ])
    expect(inventory.server[0]?.text).toBe(0)
  })

  it('gives the version of what the phone holds, and no version of what runs on the server', () => {
    const inventory = licenceInventoryOf({ phone: [preact], server: [cookie] }, {})

    expect(inventory.phone[0]?.version).toBe('10.29.8')
    expect(inventory.server).toEqual([
      { name: 'cookie', licences: ['MIT'], holders: ['Copyright (c) 2015 Douglas Christopher Wilson'], text: 0 },
    ])
  })

  it('lists once a package the server holds in two versions with the same notice', () => {
    const another: ShippedPackage = { ...cookie, manifest: { ...cookie.manifest, version: '1.0.0' } }

    expect(licenceInventoryOf({ phone: [], server: [cookie, another] }, {}).server).toHaveLength(1)
  })
})
