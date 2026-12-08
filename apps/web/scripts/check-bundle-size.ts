import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { type BudgetReport, bundleManifestOf, bundleSizeReport } from './bundle-size.ts'

const distDirectory = join(import.meta.dirname, '..', 'dist')
const manifestName = join('.vite', 'manifest.json')
const builtFiles = readdirSync(distDirectory, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .filter((path) => relative(distDirectory, path) !== manifestName)
  .map((path) => ({ name: relative(distDirectory, path).split(sep).join('/'), content: readFileSync(path) }))
const manifest = bundleManifestOf(JSON.parse(readFileSync(join(distDirectory, manifestName), 'utf8')))
const report = bundleSizeReport(manifest, builtFiles)
rmSync(join(distDirectory, '.vite'), { recursive: true })
const kilobytes = (bytes: number) => (bytes / 1000).toFixed(2)
const summaryOf = (label: string, budget: BudgetReport) =>
  `${label}: ${kilobytes(budget.totalGzipBytes)} kB gzip of a ${kilobytes(budget.budgetBytes)} kB budget`
const budgets: [string, BudgetReport][] = [
  ['JavaScript before the map', report.firstDownload],
  ['JavaScript of the map', report.map],
  ...report.parts
    .filter(({ budget }) => budget.files.length > 0)
    .map(({ part, budget }): [string, BudgetReport] => [
      `JavaScript of « ${part} », loaded at the rider's request`,
      budget,
    ]),
]
let failed = false

for (const [label, budget] of budgets) {
  const summary = summaryOf(label, budget)

  if (budget.withinBudget) {
    console.log(summary)
  } else {
    console.error(`${summary}: over budget (003 research R12, 006 research R8)`)
    failed = true
  }
}

if (report.workerScripts.length > 0) {
  const sizes = report.workerScripts.map(({ name, gzipBytes }) => `${name} ${kilobytes(gzipBytes)} kB`).join(', ')
  console.log(`The worker's scripts, fetched by the browser beside the page (004 T046): ${sizes} gzip`)
}

if (report.unassignedScripts.length > 0) {
  console.error(
    `Scripts that no budget counts (a new lazy part must be named, 006 contracts/on-request-parts.md): ${report.unassignedScripts.join(', ')}`,
  )
  failed = true
}

if (report.partsLoadedAtOnce.length > 0) {
  console.error(
    `Parts that every open would load, when only the rider's request should: ${report.partsLoadedAtOnce.join(', ')}`,
  )
  failed = true
}

if (report.lateStylesheets.length > 0) {
  console.error(
    `Stylesheets that a lazy part would wait for, and never ask again after a failed download: ${report.lateStylesheets.join(', ')}`,
  )
  failed = true
}

console.log(
  `Beside the budgets: CSS ${kilobytes(report.cssGzipBytes)} kB gzip, fonts ${kilobytes(report.fontBytes)} kB, map glyphs ${kilobytes(report.glyphBytes)} kB (research R17, 003 research R3)`,
)

if (failed) {
  process.exit(1)
}
