export interface PackageManifest {
  name: string
  version: string
  license?: string | undefined
  author?: string | { name: string } | undefined
}

export interface ShippedPackage {
  manifest: PackageManifest
  licenceFiles: readonly { name: string; text: string }[]
  readme?: string | undefined
}

export interface InventoryEntry {
  name: string
  version?: string
  licences: string[]
  holders: string[]
  text: number
}

export interface LicenceInventory {
  texts: string[]
  phone: InventoryEntry[]
  server: InventoryEntry[]
}

export const allowedLicences: readonly string[] = [
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
]

const choiceOrder: readonly string[] = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause']
const alternatives = /^\(?([\w.-]+(?: OR [\w.-]+)+)\)?$/

const packagesOfVirtualModules: Readonly<Partial<Record<string, string>>> = {
  '\0vite/modulepreload-polyfill.js': 'vite',
  '\0vite/preload-helper.js': 'vite',
  '\0rolldown/runtime.js': 'rolldown',
  '/@vite-plugin-pwa/virtual:pwa-register': 'vite-plugin-pwa',
}

const packageFolder = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//
const innerPackage = /node_modules\/((?:@[^/]+\/)?[^/]+)\//g
const workboxMarker = /\bworkbox:([a-z-]+):\d+\.\d+\.\d+/g

export function packageFolderOf(moduleId: string): string | undefined {
  return packageFolder.exec(moduleId.split('?')[0] ?? moduleId)?.[1]
}

export function packageOfVirtualModule(moduleId: string): string {
  const name = packagesOfVirtualModules[moduleId]

  if (name === undefined) {
    throw new Error(`The build contains a module of unknown origin: ${JSON.stringify(moduleId)}`)
  }

  return name
}

export function packagesInSourceMap(sources: readonly string[]): string[] {
  const names = sources.flatMap((source) => [...source.matchAll(innerPackage)].at(-1)?.[1] ?? [])

  return [...new Set(names)].sort()
}

export function workboxPackagesIn(workerSources: readonly string[]): string[] {
  const names = workerSources.flatMap((source) =>
    [...source.matchAll(workboxMarker)].flatMap(([, module]) => (module === undefined ? [] : [`workbox-${module}`])),
  )

  return [...new Set(names)].sort()
}

export function chosenLicence({ name, license }: Pick<PackageManifest, 'name' | 'license'>): string {
  const offered = alternatives.exec(license ?? '')?.[1]?.split(' OR ') ?? [license ?? 'none']
  const chosen = choiceOrder.find((licence) => offered.includes(licence)) ?? offered[0]

  if (chosen === undefined || !allowedLicences.includes(chosen)) {
    throw new Error(`The licence of ${name} is not in the allowed list: ${license ?? 'none declared'}`)
  }

  return chosen
}

const familyMarkers: readonly { marker: RegExp; licence: string }[] = [
  { marker: /permission is hereby granted, free of charge/g, licence: 'MIT' },
  { marker: /permission to use, copy, modify,? and(?:\/or)? distribute [^.]{0,120}provided that/g, licence: 'ISC' },
  { marker: /redistribution and use in source and binary forms/g, licence: 'BSD-2-Clause' },
  { marker: /blue oak model license/g, licence: 'BlueOak-1.0.0' },
  { marker: /apache license,? version 2\.0/g, licence: 'Apache-2.0' },
  { marker: /cc0 1\.0 universal/g, licence: 'CC0-1.0' },
  { marker: /gnu (?:affero |lesser |library )?general public license/g, licence: 'GNU' },
  { marker: /mozilla public license/g, licence: 'MPL' },
]
const endorsementClause = 'endorse or promote products'

export function licencesInText(text: string): string[] {
  const flat = text.toLowerCase().replace(/\s+/g, ' ')
  const found = familyMarkers
    .flatMap(({ marker, licence }) => [...flat.matchAll(marker)].map(({ index }) => ({ index, licence })))
    .sort((first, second) => first.index - second.index)
  const licences = found.map(({ index, licence }, at) => {
    const part = flat.slice(index, found[at + 1]?.index)

    return licence === 'BSD-2-Clause' && part.includes(endorsementClause) ? 'BSD-3-Clause' : licence
  })

  return [...new Set(licences)]
}

function checkedLicences(name: string, text: string): string[] {
  const licences = licencesInText(text)
  const refused = licences.filter((licence) => !allowedLicences.includes(licence))

  if (licences.length === 0 || refused.length > 0) {
    const problem =
      licences.length === 0 ? 'is not recognised' : `holds a licence that is not allowed (${refused.join(', ')})`
    throw new Error(`The licence text of ${name} ${problem}`)
  }

  return licences
}

const partTitle = /^=+ (.+?) =+$/
const bundledDependencies = /^#+ Licenses of bundled dependencies$/m

function partForLicence(text: string, licence: string): string {
  const own = text.split(bundledDependencies)[0] ?? text
  const lines = own.split('\n')
  const start = lines.findIndex((line) => partTitle.exec(line)?.[1]?.startsWith(licence) === true)

  if (start === -1) {
    return own
  }

  const end = lines.findIndex((line, at) => at > start && partTitle.test(line))

  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n')
}

const wholeName = /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/i

function licenceTextOf({ manifest, licenceFiles }: ShippedPackage, licence: string): string | undefined {
  const namedForIt = licenceFiles.find(({ name }) => name.toLowerCase().includes(`-${licence.toLowerCase()}`))
  const file = namedForIt ?? licenceFiles.find(({ name }) => wholeName.test(name))

  if (file === undefined && licenceFiles.length > 0) {
    throw new Error(`No licence file of ${manifest.name} is named for ${licence}`)
  }

  return file === undefined ? undefined : partForLicence(file.text.replaceAll('\r\n', '\n'), licence)
}

const notice = /\b(?:Copyright|COPYRIGHT)\s+(?:\([cC]\)|©|\d{4}|[A-Z])/
const sentenceOnCopyright = /\bcopyright (?:holder|owner|licen[cs]e|notice|law|interest|statement)/i
const permission = /^(?:Permission (?:is|to)\b|Redistribution and use\b)/
const licenceTitle = /^#* ?\(?(?:the )?(?:mit|isc|bsd)(?:[\w -]*licen[cs]e|-\d-clause)?\)?(?: \(mit\))?:?$/i
const onlyYears = /^Copyright\s+(?:\(c\)\s*)?[\d\s,-]*$/i

function isNotice(line: string): boolean {
  return notice.test(line) && !sentenceOnCopyright.test(line)
}

function noticesIn(text: string): string[] {
  return text
    .split('\n')
    .filter(isNotice)
    .map((line) => line.trim())
}

interface LicenceParts {
  notices: string[]
  text: string
}

export function licencePartsOf(file: string): LicenceParts {
  const lines = file.trim().split('\n')
  const firstNotice = lines.findIndex(isNotice)
  const body = lines.findIndex((line) => permission.test(line.trim()))
  const onlyATitleComesBefore = lines
    .slice(0, firstNotice)
    .every((line) => line.trim() === '' || licenceTitle.test(line.trim()))
  const noticesComeFirst = firstNotice !== -1 && lines.findLastIndex(isNotice) < body && onlyATitleComesBefore

  if (noticesComeFirst) {
    const notices = lines.slice(firstNotice, body).map((line) => line.trim())

    return {
      notices: notices.filter((line) => line !== '' && !licenceTitle.test(line)),
      text: lines.slice(body).join('\n'),
    }
  }

  return { notices: noticesIn(file), text: lines.join('\n') }
}

const packagesWithoutANamedHolder: readonly string[] = ['@isaacs/nonrecursive-glob-match']

function authorOf({ name, author }: PackageManifest): string[] {
  const written = typeof author === 'string' ? author : author?.name
  const person = written?.replace(/\s*[<(].*$/, '').trim() ?? ''

  if (person === '' && !packagesWithoutANamedHolder.includes(name)) {
    throw new Error(`Neither the licence file, the README nor the manifest of ${name} names its holder`)
  }

  return person === '' ? [] : [person]
}

function holdersOf(manifest: PackageManifest, notices: readonly string[]): string[] {
  const someoneIsNamed = notices.some((line) => !onlyYears.test(line))

  if (someoneIsNamed) {
    return [...new Set(notices)]
  }

  return notices.length === 0 ? authorOf(manifest) : [[...notices, ...authorOf(manifest)].join(' ')]
}

function sameTextKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’“”'`"]+/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

function inOrderOfName(first: InventoryEntry, second: InventoryEntry): number {
  return first.name < second.name ? -1 : Number(first.name > second.name)
}

function withoutRepeats(entries: readonly InventoryEntry[]): InventoryEntry[] {
  const written = entries.map((entry) => JSON.stringify(entry))

  return entries.filter((entry, at) => written.indexOf(JSON.stringify(entry)) === at)
}

export function licenceInventoryOf(
  shipped: { phone: readonly ShippedPackage[]; server: readonly ShippedPackage[] },
  standardTexts: Readonly<Partial<Record<string, string>>>,
): LicenceInventory {
  const texts: string[] = []
  const keys: string[] = []

  function placeOf(text: string): number {
    const key = sameTextKey(text)

    if (!keys.includes(key)) {
      keys.push(key)
      texts.push(text)
    }

    return keys.indexOf(key)
  }

  function entryOf(shippedPackage: ShippedPackage): InventoryEntry {
    const { manifest } = shippedPackage
    const licence = chosenLicence(manifest)
    const ownFile = licenceTextOf(shippedPackage, licence)
    const file = ownFile ?? standardTexts[licence]

    if (file === undefined) {
      throw new Error(`${manifest.name} has no licence file, and no standard text of ${licence} is kept`)
    }

    const { notices, text } = licencePartsOf(file)
    const noticesOfTheReadme = ownFile === undefined ? noticesIn(shippedPackage.readme ?? '') : []

    return {
      name: manifest.name,
      licences: checkedLicences(manifest.name, text),
      holders: holdersOf(manifest, [...notices, ...noticesOfTheReadme]),
      text: placeOf(text.trim()),
    }
  }

  const phone = shipped.phone.map((held) => ({ ...entryOf(held), version: held.manifest.version }))
  const server = shipped.server.map(entryOf)

  return { texts, phone: phone.sort(inOrderOfName), server: withoutRepeats(server.sort(inOrderOfName)) }
}
