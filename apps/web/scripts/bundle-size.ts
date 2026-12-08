import { gzipSync } from 'node:zlib'
import { z } from 'zod'
import { type OnRequestPart, onRequestParts } from './on-request-parts.ts'

export const firstDownloadBudgetBytes = 150_000
export const mapBudgetBytes = 500_000
export const onRequestPartBudgetBytes = 30_000

const manifestSchema = z.record(
  z.string(),
  z.object({
    file: z.string(),
    name: z.optional(z.string()),
    isEntry: z.optional(z.boolean()),
    imports: z.optional(z.array(z.string())),
    dynamicImports: z.optional(z.array(z.string())),
    css: z.optional(z.array(z.string())),
    assets: z.optional(z.array(z.string())),
  }),
)

export type BundleManifest = z.infer<typeof manifestSchema>

export function bundleManifestOf(data: unknown): BundleManifest {
  return manifestSchema.parse(data)
}

export interface BuiltFile {
  name: string
  content: string | Uint8Array
}

export interface Budgets {
  firstDownload: number
  map: number
  onRequestPart: number
}

export interface BudgetReport {
  files: { name: string; gzipBytes: number }[]
  totalGzipBytes: number
  budgetBytes: number
  withinBudget: boolean
}

export interface BundleSizeReport {
  firstDownload: BudgetReport
  map: BudgetReport
  parts: { part: OnRequestPart; budget: BudgetReport }[]
  workerScripts: { name: string; gzipBytes: number }[]
  unassignedScripts: string[]
  partsLoadedAtOnce: OnRequestPart[]
  lateStylesheets: string[]
  cssGzipBytes: number
  fontBytes: number
  glyphBytes: number
}

function isScript(name: string): boolean {
  return name.endsWith('.js') || name.endsWith('.mjs')
}

function withStaticImports(manifest: BundleManifest, keys: readonly string[]): string[] {
  const reached: string[] = []
  const pending = [...keys]

  for (let key = pending.shift(); key !== undefined; key = pending.shift()) {
    if (reached.includes(key)) {
      continue
    }

    reached.push(key)
    pending.push(...(manifest[key]?.imports ?? []))
  }

  return reached
}

function lazyRootsFrom(manifest: BundleManifest, firstKeys: readonly string[]): string[] {
  const roots: string[] = []
  const pending = firstKeys.flatMap((key) => manifest[key]?.dynamicImports ?? [])

  for (let root = pending.shift(); root !== undefined; root = pending.shift()) {
    if (firstKeys.includes(root) || roots.includes(root)) {
      continue
    }

    roots.push(root)
    pending.push(...withStaticImports(manifest, [root]).flatMap((key) => manifest[key]?.dynamicImports ?? []))
  }

  return roots
}

function scriptsOf(manifest: BundleManifest, keys: readonly string[]): string[] {
  const files = keys.flatMap((key) => {
    const chunk = manifest[key]

    return chunk === undefined ? [] : [chunk.file, ...(chunk.assets ?? [])]
  })

  return files.filter((file, at) => isScript(file) && files.indexOf(file) === at)
}

function stylesheetsOf(manifest: BundleManifest, keys: readonly string[]): string[] {
  const files = keys.flatMap((key) => manifest[key]?.css ?? [])

  return files.filter((file, at) => files.indexOf(file) === at)
}

const pageName = 'index.html'
const mapChunkName = 'map-entry'
const workerScriptAtTheRoot = /^(?:sw|workbox-[\w-]+)\.js$/
const pageCodeOfTheWorkerLibrary = '/node_modules/workbox-window/'
const scriptNamedByThePage = /<(?:script|link rel="modulepreload")[^>]*?(?:src|href)="\/([^"]+\.m?js)"/g

function scriptsNamedBy(page: BuiltFile | undefined): string[] {
  if (page === undefined) {
    return []
  }

  const html = typeof page.content === 'string' ? page.content : Buffer.from(page.content).toString('utf8')

  return [...html.matchAll(scriptNamedByThePage)].flatMap(([, file]) => (file === undefined ? [] : [file]))
}

function byteLengthOf(content: string | Uint8Array): number {
  return typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength
}

function gzipSizes(names: readonly string[], builtFiles: readonly BuiltFile[]): { name: string; gzipBytes: number }[] {
  return names.flatMap((name) => {
    const built = builtFiles.find((file) => file.name === name)

    return built === undefined ? [] : [{ name, gzipBytes: gzipSync(built.content).length }]
  })
}

function budgetReport(names: readonly string[], builtFiles: readonly BuiltFile[], budgetBytes: number): BudgetReport {
  const files = gzipSizes(names, builtFiles)
  const totalGzipBytes = files.reduce((sum, file) => sum + file.gzipBytes, 0)

  return { files, totalGzipBytes, budgetBytes, withinBudget: totalGzipBytes <= budgetBytes }
}

function bytesOf(builtFiles: readonly BuiltFile[], extension: string): number {
  return builtFiles
    .filter(({ name }) => name.endsWith(extension))
    .reduce((sum, { content }) => sum + byteLengthOf(content), 0)
}

export function bundleSizeReport(
  manifest: BundleManifest,
  builtFiles: readonly BuiltFile[],
  budgets: Budgets = {
    firstDownload: firstDownloadBudgetBytes,
    map: mapBudgetBytes,
    onRequestPart: onRequestPartBudgetBytes,
  },
): BundleSizeReport {
  const pageScripts = scriptsNamedBy(builtFiles.find(({ name }) => name === pageName))
  const entryKeys = Object.keys(manifest).filter(
    (key) =>
      manifest[key]?.isEntry === true ||
      pageScripts.includes(manifest[key]?.file ?? '') ||
      key.includes(pageCodeOfTheWorkerLibrary),
  )
  const firstKeys = withStaticImports(manifest, entryKeys)
  const firstScripts = scriptsOf(manifest, firstKeys)
  const lazyRoots = lazyRootsFrom(manifest, firstKeys)
  const lazyScriptsNamed = (name: string) => {
    const roots = lazyRoots.filter((key) => manifest[key]?.name === name)

    return scriptsOf(manifest, withStaticImports(manifest, roots)).filter((file) => !firstScripts.includes(file))
  }

  const mapScripts = lazyScriptsNamed(mapChunkName)
  const partScripts = onRequestParts.map((part) => ({ part, scripts: lazyScriptsNamed(part) }))
  const firstStylesheets = stylesheetsOf(manifest, firstKeys)
  const workerScripts = builtFiles.map(({ name }) => name).filter((name) => workerScriptAtTheRoot.test(name))
  const assignedScripts = [
    ...firstScripts,
    ...mapScripts,
    ...partScripts.flatMap(({ scripts }) => scripts),
    ...workerScripts,
  ]

  return {
    firstDownload: budgetReport(firstScripts, builtFiles, budgets.firstDownload),
    map: budgetReport(mapScripts, builtFiles, budgets.map),
    parts: partScripts.map(({ part, scripts }) => ({
      part,
      budget: budgetReport(scripts, builtFiles, budgets.onRequestPart),
    })),
    workerScripts: gzipSizes(workerScripts, builtFiles),
    unassignedScripts: builtFiles
      .map(({ name }) => name)
      .filter((name) => isScript(name) && !assignedScripts.includes(name)),
    partsLoadedAtOnce: onRequestParts.filter((part) => firstKeys.some((key) => manifest[key]?.name === part)),
    lateStylesheets: stylesheetsOf(manifest, withStaticImports(manifest, lazyRoots)).filter(
      (file) => !firstStylesheets.includes(file),
    ),
    cssGzipBytes: builtFiles
      .filter(({ name }) => name.endsWith('.css'))
      .reduce((sum, { content }) => sum + gzipSync(content).length, 0),
    fontBytes: bytesOf(builtFiles, '.woff2'),
    glyphBytes: bytesOf(builtFiles, '.pbf'),
  }
}
