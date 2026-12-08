import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { moduleIdsOf } from './shipped-modules.ts'
import { buildToolsOf, installedFoldersOf, packageFoldersOf, packagesIn, workboxFoldersOf } from './shipped-packages.ts'

let workspace = ''

function write(path: string, content: unknown): string {
  const file = join(workspace, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))

  return file
}

function installed(path: string, manifest: object = {}): string {
  write(`${path}/package.json`, { name: path.split('node_modules/').at(-1), version: '1.0.0', ...manifest })

  return join(workspace, path)
}

function foldersOf(...moduleIds: string[]) {
  return packageFoldersOf({ moduleIds, workspace, buildTools: (name) => `the tool ${name}` })
}

beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), 'shipped-packages-')))
})

afterEach(() => {
  rmSync(workspace, { recursive: true })
})

describe('what the build contains (006 contracts/licence-inventory.md)', () => {
  it('takes the modules a chunk really holds and the files copied from a package, each once', () => {
    expect(
      moduleIdsOf(
        [
          {
            type: 'chunk',
            modules: {
              '/w/a.js': { renderedLength: 12 },
              '/w/unused.js': { renderedLength: 0 },
              '/w/b.css': { renderedLength: 0 },
            },
          },
          { type: 'chunk', modules: { '/w/a.js': { renderedLength: 3 } } },
          { type: 'asset', originalFileNames: ['../../node_modules/maplibre-gl/worker.mjs'] },
          { type: 'asset' },
        ],
        '/w/apps/web',
      ),
    ).toEqual(['/w/a.js', '/w/b.css', '/w/node_modules/maplibre-gl/worker.mjs'])
  })

  it("leaves out the app's own files, and asks the build tools for a virtual module", () => {
    expect(foldersOf(join(workspace, 'apps/web/src/main.tsx'), '\0vite/preload-helper.js')).toEqual(['the tool vite'])
    expect(() => foldersOf('/elsewhere/file.js')).toThrow('unknown origin')
  })

  it('adds the packages inside a prebuilt one, read from its source map', () => {
    const outer = installed('node_modules/maplibre-gl')
    const inner = installed('node_modules/pbf')
    const bundle = write('node_modules/maplibre-gl/dist/maplibre-gl.mjs', '')
    write('node_modules/maplibre-gl/dist/maplibre-gl.mjs.map', { sources: ['../src/a.ts', '../node_modules/pbf/b.js'] })

    expect(foldersOf(bundle)).toEqual([outer, inner])
  })

  it('refuses a prebuilt package whose inner package is not installed: its licence could not be read', () => {
    installed('node_modules/maplibre-gl')
    const bundle = write('node_modules/maplibre-gl/dist/maplibre-gl.mjs', '')
    write('node_modules/maplibre-gl/dist/maplibre-gl.mjs.map', { sources: ['../node_modules/missing/b.js'] })

    expect(() => foldersOf(bundle)).toThrow('missing')
  })

  it('finds the build tools and the Workbox modules where they are installed', () => {
    const vite = installed('node_modules/vite')
    const rolldown = installed('node_modules/vite/node_modules/rolldown')
    installed('node_modules/vite-plugin-pwa')
    installed('node_modules/workbox-build')
    const core = installed('node_modules/workbox-core')

    expect(['vite', 'rolldown'].map(buildToolsOf(workspace))).toEqual([vite, rolldown])
    expect(workboxFoldersOf(workspace, ['self["workbox:core:7.4.0"]&&_()'])).toEqual([core])
  })

  it('refuses a worker that names no Workbox module', () => {
    expect(() => workboxFoldersOf(workspace, ['self.addEventListener("fetch", () => {})'])).toThrow('Workbox')
  })
})

describe('what the server installs (006 contracts/licence-inventory.md)', () => {
  it('walks its production dependencies to the end, loops included, and never its development ones', () => {
    const server = installed('apps/server', { dependencies: { fastify: '5' }, devDependencies: { vite: '8' } })
    const fastify = installed('node_modules/fastify', { dependencies: { pino: '10' } })
    const pino = installed('node_modules/pino', {
      dependencies: { fastify: '5' },
      optionalDependencies: { absent: '1' },
    })
    installed('node_modules/vite')

    expect(installedFoldersOf(server)).toEqual([fastify, pino])
  })

  it('refuses a dependency that is not installed', () => {
    const server = installed('apps/server', { dependencies: { missing: '5' } })

    expect(() => installedFoldersOf(server)).toThrow('missing')
  })

  it('reads the manifest and every licence file of each package once', () => {
    const fastify = installed('node_modules/fastify', { license: 'MIT', author: { name: 'Someone' } })
    write('node_modules/fastify/LICENSE', 'one')
    write('node_modules/fastify/LICENSE-MIT', 'two')
    write('node_modules/fastify/README.md', 'three')

    expect(packagesIn([fastify, fastify])).toEqual([
      {
        manifest: { name: 'fastify', version: '1.0.0', license: 'MIT', author: { name: 'Someone' } },
        licenceFiles: [
          { name: 'LICENSE', text: 'one' },
          { name: 'LICENSE-MIT', text: 'two' },
        ],
        readme: 'three',
      },
    ])
  })
})
