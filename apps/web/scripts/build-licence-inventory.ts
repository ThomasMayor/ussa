import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'
import { z } from 'zod'
import { licenceInventoryOf } from './licence-inventory.ts'
import { moduleIdsOf, shippedModulesFile } from './shipped-modules.ts'
import { buildToolsOf, installedFoldersOf, packageFoldersOf, packagesIn, workboxFoldersOf } from './shipped-packages.ts'

const webFolder = join(import.meta.dirname, '..')
const workspace = join(webFolder, '..', '..')
const serverFolder = join(workspace, 'apps', 'server')
const distFolder = join(webFolder, 'dist')
const inventoryPath = join(webFolder, 'src', 'about', 'credits', 'licence-inventory.json')
const standardTexts = {
  MIT: readFileSync(join(import.meta.dirname, 'standard-licences', 'mit.txt'), 'utf8'),
}
const buildTools = buildToolsOf(webFolder)

function phoneFolders(): string[] {
  const moduleIds = z.array(z.string()).parse(JSON.parse(readFileSync(join(distFolder, shippedModulesFile), 'utf8')))
  const workerSources = readdirSync(distFolder)
    .filter((name) => /^(?:sw|workbox-[\w-]+)\.js$/.test(name))
    .map((name) => readFileSync(join(distFolder, name), 'utf8'))

  return [...packageFoldersOf({ moduleIds, workspace, buildTools }), ...workboxFoldersOf(webFolder, workerSources)]
}

async function serverFolders(): Promise<string[]> {
  const moduleIds: string[] = []
  await build({
    root: serverFolder,
    configFile: join(serverFolder, 'vite.config.ts'),
    logLevel: 'error',
    build: { write: false },
    plugins: [
      {
        name: 'modules-of-the-server',
        generateBundle(_options, bundle) {
          moduleIds.push(...moduleIdsOf(Object.values(bundle), serverFolder))
        },
      },
    ],
  })

  if (moduleIds.length === 0) {
    throw new Error('The build of the server gave no module')
  }

  return [...packageFoldersOf({ moduleIds, workspace, buildTools }), ...installedFoldersOf(serverFolder)]
}

const inventory = licenceInventoryOf(
  { phone: packagesIn(phoneFolders()), server: packagesIn(await serverFolders()) },
  standardTexts,
)
const written = `${JSON.stringify(inventory, null, 2)}\n`
const counts = `${String(inventory.phone.length)} packages on the phone, ${String(inventory.server.length)} on the server, ${String(inventory.texts.length)} licence texts`

if (process.argv.includes('--write')) {
  writeFileSync(inventoryPath, written)
  console.log(`Licence inventory written: ${counts}`)
} else if (readFileSync(inventoryPath, 'utf8') === written) {
  console.log(`Licence inventory up to date: ${counts}`)
} else {
  console.error(
    'Licence inventory out of date: run pnpm --filter @nearby-departures/web licence-inventory, read the change, and commit it (006 contracts/licence-inventory.md)',
  )
  process.exit(1)
}
