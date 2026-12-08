import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  type BuiltFile,
  bundleManifestOf,
  bundleSizeReport,
  firstDownloadBudgetBytes,
  mapBudgetBytes,
  onRequestPartBudgetBytes,
} from './bundle-size.ts'
import { OnRequestPart, onRequestPartOf } from './on-request-parts.ts'

const noise = (lines: number) =>
  Array.from({ length: lines }, (_, index) => `const v${String(index)} = ${String(index * 7919)}`).join('\n')
const manifest = bundleManifestOf({
  'index.html': {
    file: 'assets/index-a.js',
    isEntry: true,
    imports: ['_shared-b.js'],
    dynamicImports: ['src/map/map-view.ts'],
    css: ['assets/index-c.css'],
  },
  '_shared-b.js': { file: 'assets/shared-b.js' },
  'src/map/map-view.ts': {
    file: 'assets/map-view-d.js',
    name: 'map-entry',
    isDynamicEntry: true,
    imports: ['_shared-b.js', '_maplibre-e.js'],
    css: ['assets/map-view-f.css'],
    assets: ['assets/maplibre-gl-worker-g.mjs'],
  },
  '_maplibre-e.js': { file: 'assets/maplibre-e.js' },
  'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs': { file: 'assets/maplibre-gl-worker-g.mjs' },
})
const builtFiles: BuiltFile[] = [
  { name: 'assets/index-a.js', content: 'const a = 1\n'.repeat(1000) },
  { name: 'assets/shared-b.js', content: 'export const b = 2\n' },
  { name: 'assets/map-view-d.js', content: 'export const d = 4\n' },
  { name: 'assets/maplibre-e.js', content: noise(400) },
  { name: 'assets/maplibre-gl-worker-g.mjs', content: noise(200) },
  { name: 'assets/index-c.css', content: 'body { color: red }\n'.repeat(5000) },
  { name: 'assets/map-view-f.css', content: '.map { gap: 4px }\n' },
  { name: 'fonts/nearby-sans-semi-condensed-500.woff2', content: new Uint8Array(12_908) },
  { name: 'fonts/nearby-sans-semi-condensed-800.woff2', content: new Uint8Array(12_812) },
  { name: 'fonts/OFL.txt', content: 'licence\n' },
  { name: 'map-glyphs/Noto Sans Regular/0-255.pbf', content: new Uint8Array(76_044) },
  { name: 'map-glyphs/Noto Sans Medium/0-255.pbf', content: new Uint8Array(77_628) },
]
const budgets = {
  firstDownload: firstDownloadBudgetBytes,
  map: mapBudgetBytes,
  onRequestPart: onRequestPartBudgetBytes,
}
const gzipBytesOf = (name: string) => gzipSync(builtFiles.find((file) => file.name === name)?.content ?? '').length

describe('bundleSizeReport (T056, research R12: two JavaScript budgets read from the build manifest)', () => {
  it("has a budget of 150 kB of gzipped JavaScript before the map (constitution 0.6.0), of 500 kB for the map, and of 30 kB for each part loaded at the rider's request (constitution 0.8.0)", () => {
    expect(firstDownloadBudgetBytes).toBe(150_000)
    expect(mapBudgetBytes).toBe(500_000)
    expect(onRequestPartBudgetBytes).toBe(30_000)
  })

  it('counts in the first download the entry chunk and the chunks it imports, and nothing the map loads later', () => {
    const report = bundleSizeReport(manifest, builtFiles)

    expect(report.firstDownload.files.map(({ name }) => name)).toEqual(['assets/index-a.js', 'assets/shared-b.js'])
    expect(report.firstDownload.totalGzipBytes).toBe(
      gzipBytesOf('assets/index-a.js') + gzipBytesOf('assets/shared-b.js'),
    )
    expect(report.firstDownload.withinBudget).toBe(true)
  })

  it('counts in the map budget the lazy chunk, the chunks only it imports and its worker', () => {
    const report = bundleSizeReport(manifest, builtFiles)

    expect(report.map.files.map(({ name }) => name)).toEqual([
      'assets/map-view-d.js',
      'assets/maplibre-gl-worker-g.mjs',
      'assets/maplibre-e.js',
    ])
    expect(report.map.totalGzipBytes).toBe(
      gzipBytesOf('assets/map-view-d.js') +
        gzipBytesOf('assets/maplibre-e.js') +
        gzipBytesOf('assets/maplibre-gl-worker-g.mjs'),
    )
    expect(report.map.withinBudget).toBe(true)
  })

  it('says when either budget is passed, each on its own', () => {
    const overFirst = bundleSizeReport(manifest, builtFiles, { ...budgets, firstDownload: 30 })
    const overMap = bundleSizeReport(manifest, builtFiles, { ...budgets, map: 1000 })

    expect(overFirst.firstDownload.withinBudget).toBe(false)
    expect(overFirst.map.withinBudget).toBe(true)
    expect(overMap.firstDownload.withinBudget).toBe(true)
    expect(overMap.map.withinBudget).toBe(false)
  })

  it('holds a budget met to the byte and fails one byte over', () => {
    const first = bundleSizeReport(manifest, builtFiles).firstDownload.totalGzipBytes

    expect(
      bundleSizeReport(manifest, builtFiles, { ...budgets, firstDownload: first }).firstDownload.withinBudget,
    ).toBe(true)
    expect(
      bundleSizeReport(manifest, builtFiles, { ...budgets, firstDownload: first - 1 }).firstDownload.withinBudget,
    ).toBe(false)
  })

  it('names a script that neither budget counts, so that no code escapes them', () => {
    const report = bundleSizeReport(manifest, [...builtFiles, { name: 'assets/stray-h.js', content: 'stray()\n' }])

    expect(report.unassignedScripts).toEqual(['assets/stray-h.js'])
    expect(bundleSizeReport(manifest, builtFiles).unassignedScripts).toEqual([])
  })

  it('names a stylesheet that only a lazy chunk loads: after a failed download it would never be asked again', () => {
    const withoutOne = bundleManifestOf({
      'index.html': { file: 'assets/index-a.js', isEntry: true, dynamicImports: ['lazy'], css: ['assets/index-c.css'] },
      lazy: { file: 'assets/lazy-b.js', name: 'map-entry', css: ['assets/index-c.css'] },
    })

    expect(bundleSizeReport(manifest, builtFiles).lateStylesheets).toEqual(['assets/map-view-f.css'])
    expect(bundleSizeReport(withoutOne, builtFiles).lateStylesheets).toEqual([])
  })

  it('reports the gzipped CSS, the fonts and the glyphs beside the budgets', () => {
    const report = bundleSizeReport(manifest, builtFiles)

    expect(report.cssGzipBytes).toBe(gzipBytesOf('assets/index-c.css') + gzipBytesOf('assets/map-view-f.css'))
    expect(report.fontBytes).toBe(12_908 + 12_812)
    expect(report.glyphBytes).toBe(76_044 + 77_628)
  })

  describe("the parts loaded only at the rider's request (006 contracts/on-request-parts.md)", () => {
    const withTheParts = bundleManifestOf({
      '_app-a.js': {
        file: 'assets/app-a.js',
        name: 'app',
        isEntry: true,
        dynamicImports: ['src/map/map-entry.ts', '_credits-c.js', '_scan-s.js'],
      },
      'src/map/map-entry.ts': {
        file: 'assets/map-entry-m.js',
        name: 'map-entry',
        imports: ['_app-a.js', '_runtime-r.js'],
        assets: ['assets/maplibre-gl-worker-w.mjs'],
      },
      '_credits-c.js': { file: 'assets/credits-c.js', name: 'credits-section', imports: ['_app-a.js'] },
      '_scan-s.js': { file: 'assets/scan-s.js', name: 'scan-view', imports: ['_app-a.js'] },
      '_runtime-r.js': { file: 'assets/runtime-r.js', name: 'runtime' },
    })
    const partFiles: BuiltFile[] = [
      { name: 'assets/app-a.js', content: 'app()\n' },
      { name: 'assets/map-entry-m.js', content: 'map()\n' },
      { name: 'assets/maplibre-gl-worker-w.mjs', content: 'worker()\n' },
      { name: 'assets/runtime-r.js', content: 'runtime()\n' },
      { name: 'assets/credits-c.js', content: noise(100) },
      { name: 'assets/scan-s.js', content: noise(50) },
    ]
    const namesOf = (report: { files: { name: string }[] } | undefined) => report?.files.map(({ name }) => name)

    it('gives each part its own report and budget, outside the first download and the map', () => {
      const report = bundleSizeReport(withTheParts, partFiles)

      expect(namesOf(report.firstDownload)).toEqual(['assets/app-a.js'])
      expect(namesOf(report.map)).toEqual([
        'assets/map-entry-m.js',
        'assets/maplibre-gl-worker-w.mjs',
        'assets/runtime-r.js',
      ])
      expect(report.parts.map(({ part }) => part)).toEqual([OnRequestPart.Scan, OnRequestPart.Credits])
      expect(report.parts.map(({ budget }) => namesOf(budget))).toEqual([['assets/scan-s.js'], ['assets/credits-c.js']])
      expect(report.parts.map(({ budget }) => budget.totalGzipBytes)).toEqual([
        gzipSync(noise(50)).length,
        gzipSync(noise(100)).length,
      ])
      expect(report.parts.map(({ budget }) => budget.budgetBytes)).toEqual([30_000, 30_000])
      expect(report.unassignedScripts).toEqual([])
    })

    it('says when one part alone is over its budget', () => {
      const scanBytes = gzipSync(noise(50)).length
      const report = bundleSizeReport(withTheParts, partFiles, { ...budgets, onRequestPart: scanBytes })

      expect(report.parts.map(({ budget }) => budget.withinBudget)).toEqual([true, false])
      expect(report.map.withinBudget).toBe(true)
    })

    it('names a part that the first download loads, through any chain of imports', () => {
      const swallowed = bundleManifestOf({
        'index.html': { file: 'assets/index-a.js', isEntry: true, imports: ['_shared.js'], dynamicImports: ['_c.js'] },
        '_shared.js': { file: 'assets/shared.js', imports: ['_c.js'] },
        '_c.js': { file: 'assets/credits-c.js', name: 'credits-section' },
      })

      expect(bundleSizeReport(swallowed, []).partsLoadedAtOnce).toEqual([OnRequestPart.Credits])
      expect(bundleSizeReport(withTheParts, partFiles).partsLoadedAtOnce).toEqual([])
    })

    it('reports a part that is not built yet as empty', () => {
      const report = bundleSizeReport(manifest, builtFiles)

      expect(report.parts.map(({ budget }) => budget.totalGzipBytes)).toEqual([0, 0])
    })

    it('leaves a lazy chunk without a known name, and what only it imports, to the scripts no budget counts', () => {
      const withAStranger = bundleManifestOf({
        'index.html': { file: 'assets/index-a.js', isEntry: true, dynamicImports: ['map', 'src/new-part.ts'] },
        map: { file: 'assets/map.js', name: 'map-entry', dynamicImports: ['src/later.ts'] },
        'src/new-part.ts': { file: 'assets/new-part.js', name: 'new-part', imports: ['_only.js'] },
        'src/later.ts': { file: 'assets/later.js', name: 'later' },
        '_only.js': { file: 'assets/only.js', name: 'only' },
      })
      const report = bundleSizeReport(
        withAStranger,
        ['index-a', 'map', 'new-part', 'only', 'later'].map((name) => ({ name: `assets/${name}.js`, content: name })),
      )

      expect(namesOf(report.map)).toEqual(['assets/map.js'])
      expect(report.unassignedScripts).toEqual(['assets/new-part.js', 'assets/only.js', 'assets/later.js'])
    })

    it('counts a part that only another lazy chunk loads', () => {
      const loadedLater = bundleManifestOf({
        'index.html': { file: 'assets/index-a.js', isEntry: true, dynamicImports: ['map'] },
        map: { file: 'assets/map.js', name: 'map-entry', imports: ['_inner.js'] },
        '_inner.js': { file: 'assets/inner.js', dynamicImports: ['credits', 'map'] },
        credits: { file: 'assets/credits-c.js', name: 'credits-section' },
      })
      const report = bundleSizeReport(
        loadedLater,
        ['index-a', 'map', 'inner', 'credits-c'].map((name) => ({ name: `assets/${name}.js`, content: name })),
      )

      expect(namesOf(report.map)).toEqual(['assets/map.js', 'assets/inner.js'])
      expect(namesOf(report.parts.find(({ part }) => part === OnRequestPart.Credits)?.budget)).toEqual([
        'assets/credits-c.js',
      ])
      expect(report.unassignedScripts).toEqual([])
    })

    it('names a stylesheet that only a part loads', () => {
      const withItsOwnStyles = bundleManifestOf({
        'index.html': { file: 'assets/index-a.js', isEntry: true, dynamicImports: ['credits'] },
        credits: { file: 'assets/credits-c.js', name: 'credits-section', css: ['assets/credits-c.css'] },
      })

      expect(bundleSizeReport(withItsOwnStyles, []).lateStylesheets).toEqual(['assets/credits-c.css'])
    })

    it('tells which part a module belongs to', () => {
      expect(onRequestPartOf('/app/apps/web/src/about/credits/credits-section.tsx')).toBe(OnRequestPart.Credits)
      expect(onRequestPartOf('/app/apps/web/src/about/credits/agpl-3.0.txt?raw')).toBe(OnRequestPart.Credits)
      expect(onRequestPartOf('/app/apps/web/src/activation/scan/scan-view.tsx')).toBe(OnRequestPart.Scan)
      expect(onRequestPartOf('/app/node_modules/.pnpm/qr@0.7.2/node_modules/qr/decode.js')).toBe(OnRequestPart.Scan)
      expect(onRequestPartOf('/app/apps/web/src/about/about-screen.tsx')).toBeUndefined()
      expect(onRequestPartOf('/app/apps/web/src/activation/activation-field.tsx')).toBeUndefined()
    })
  })

  it('starts the first download from the scripts the page names, when the build marks no entry', () => {
    const grouped = bundleManifestOf({
      '_app-a.js': { file: 'assets/app-a.js', dynamicImports: ['src/map/map-entry.ts'] },
      'src/map/map-entry.ts': { file: 'assets/map-entry-b.js', name: 'map-entry', imports: ['_app-a.js'] },
    })
    const page =
      '<script type="module" crossorigin src="/assets/app-a.js"></script><link rel="stylesheet" href="/assets/app.css">'
    const files = [
      { name: 'index.html', content: page },
      { name: 'assets/app-a.js', content: 'app()\n' },
      { name: 'assets/map-entry-b.js', content: 'map()\n' },
    ]
    const report = bundleSizeReport(grouped, files)

    expect(report.firstDownload.files.map(({ name }) => name)).toEqual(['assets/app-a.js'])
    expect(report.map.files.map(({ name }) => name)).toEqual(['assets/map-entry-b.js'])
    expect(report.unassignedScripts).toEqual([])
    expect(bundleSizeReport(grouped, files.slice(1)).unassignedScripts).toEqual([
      'assets/app-a.js',
      'assets/map-entry-b.js',
    ])
  })

  it('counts a script the page preloads in the first download', () => {
    const preloaded = bundleManifestOf({
      '_app-a.js': { file: 'assets/app-a.js' },
      '_vendor-c.js': { file: 'assets/vendor-c.js' },
    })
    const report = bundleSizeReport(preloaded, [
      {
        name: 'index.html',
        content:
          '<script type="module" src="/assets/app-a.js"></script><link rel="modulepreload" crossorigin href="/assets/vendor-c.js">',
      },
      { name: 'assets/app-a.js', content: 'app()\n' },
      { name: 'assets/vendor-c.js', content: 'vendor()\n' },
    ])

    expect(report.firstDownload.files.map(({ name }) => name)).toEqual(['assets/app-a.js', 'assets/vendor-c.js'])
  })

  it('counts once, in the first download, a script that both the page and the map name', () => {
    const shared = bundleManifestOf({
      'index.html': {
        file: 'assets/index-a.js',
        isEntry: true,
        assets: ['assets/tool-c.mjs'],
        dynamicImports: ['lazy'],
      },
      lazy: { file: 'assets/lazy-b.js', name: 'map-entry', assets: ['assets/tool-c.mjs'] },
    })
    const report = bundleSizeReport(shared, [
      { name: 'assets/index-a.js', content: 'a\n' },
      { name: 'assets/lazy-b.js', content: 'b\n' },
      { name: 'assets/tool-c.mjs', content: 'c\n' },
    ])

    expect(report.firstDownload.files.map(({ name }) => name)).toEqual(['assets/index-a.js', 'assets/tool-c.mjs'])
    expect(report.map.files.map(({ name }) => name)).toEqual(['assets/lazy-b.js'])
  })

  it("reports the worker's scripts at the root of the build beside the budgets, never as unassigned (004 T045)", () => {
    const withTheWorker = [
      ...builtFiles,
      { name: 'sw.js', content: 'self.addEventListener("fetch", () => {})\n' },
      { name: 'workbox-2fbc6a65.js', content: noise(50) },
    ]
    const report = bundleSizeReport(manifest, withTheWorker)

    expect(report.workerScripts).toEqual([
      { name: 'sw.js', gzipBytes: gzipSync(withTheWorker.at(-2)?.content ?? '').length },
      { name: 'workbox-2fbc6a65.js', gzipBytes: gzipSync(noise(50)).length },
    ])
    expect(report.unassignedScripts).toEqual([])
    expect(bundleSizeReport(manifest, builtFiles).workerScripts).toEqual([])
    expect(
      bundleSizeReport(manifest, [...builtFiles, { name: 'assets/sw.js', content: 'x\n' }]).unassignedScripts,
    ).toEqual(['assets/sw.js'])
  })

  it("counts the worker library's page code in the first download, whatever chunk holds it, never in the map's (SC-010)", () => {
    const library =
      '../../node_modules/.pnpm/workbox-window@7.4.1/node_modules/workbox-window/build/workbox-window.prod.es5.mjs'
    const lazyLibrary = bundleManifestOf({
      '_app-a.js': { file: 'assets/app-a.js', dynamicImports: [library, 'src/map/map-entry.ts'] },
      [library]: { file: 'assets/workbox-window.prod.es5-c.js', isDynamicEntry: true, imports: ['_app-a.js'] },
      'src/map/map-entry.ts': { file: 'assets/map-entry-b.js', name: 'map-entry', imports: ['_app-a.js'] },
    })
    const files = [
      { name: 'index.html', content: '<script type="module" crossorigin src="/assets/app-a.js"></script>' },
      { name: 'assets/app-a.js', content: 'app()\n' },
      { name: 'assets/workbox-window.prod.es5-c.js', content: 'export{n as Workbox}from"./app-a.js"\n' },
      { name: 'assets/map-entry-b.js', content: 'map()\n' },
    ]
    const report = bundleSizeReport(lazyLibrary, files)

    expect(report.firstDownload.files.map(({ name }) => name)).toEqual([
      'assets/app-a.js',
      'assets/workbox-window.prod.es5-c.js',
    ])
    expect(report.map.files.map(({ name }) => name)).toEqual(['assets/map-entry-b.js'])
    expect(report.unassignedScripts).toEqual([])
  })

  it('refuses a manifest that is not one', () => {
    expect(() => bundleManifestOf({ 'index.html': { isEntry: true } })).toThrow()
  })
})
