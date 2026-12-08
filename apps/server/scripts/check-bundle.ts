import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { bundleImportProblems } from './bundle-imports.ts'

const serverDirectory = join(import.meta.dirname, '..')
const bundlePath = join(serverDirectory, 'dist', 'main.js')
const manifestSchema = z.object({ dependencies: z.record(z.string(), z.string()) })
const expectedAccessesList = 'No per-person access.\nThe shared token is not accepted.\n'
const expectedConfigFailure = 'Invalid or missing environment variables: OJP_API_KEY, DATA_DIR'

const { dependencies } = manifestSchema.parse(JSON.parse(readFileSync(join(serverDirectory, 'package.json'), 'utf8')))
const productionDependencies = Object.entries(dependencies)
  .filter(([, version]) => !version.startsWith('workspace:'))
  .map(([name]) => name)

const undeclared = bundleImportProblems(readFileSync(bundlePath, 'utf8'), productionDependencies)
if (undeclared.length > 0) {
  console.error(`The server bundle imports packages that are not production dependencies: ${undeclared.join(', ')}`)
  process.exit(1)
}

function runBundle(argumentsGiven: readonly string[], environment: Record<string, string>) {
  return spawnSync(process.execPath, [bundlePath, ...argumentsGiven], {
    cwd: serverDirectory,
    env: { PATH: process.env.PATH ?? '', ...environment },
    encoding: 'utf8',
    timeout: 10_000,
  })
}

const run = runBundle([], {})
if (run.status !== 1 || run.stderr.trim() !== expectedConfigFailure) {
  console.error(`The server bundle did not start up to its configuration check:\n${run.stderr}`)
  process.exit(1)
}

const dataDirectory = mkdtempSync(join(tmpdir(), 'nearby-departures-bundle-'))
const accessesList = runBundle(['accesses', 'list'], { OJP_API_KEY: 'unused', DATA_DIR: dataDirectory })
rmSync(dataDirectory, { recursive: true })
if (accessesList.status !== 0 || accessesList.stdout !== expectedAccessesList) {
  console.error(`The server bundle did not list the accesses:\n${accessesList.stdout}${accessesList.stderr}`)
  process.exit(1)
}

console.log(
  'Server bundle checked: every import resolves and is a production dependency, and the accesses can be listed',
)
