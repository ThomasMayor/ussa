import { relative } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import {
  installedBuildDirectory,
  installedBuildMode,
  installedBuilds,
  installedServerPort,
} from './e2e/installed-builds.ts'
import { alsoOnWebkit, alsoOnWebkitTurned } from './e2e/webkit-tags.ts'

const port = 4317
const genevaBelAir = { latitude: 46.2047, longitude: 6.143 }
const mapDrawnByTheGraphicsChip = process.env.E2E_RENDERER === 'cpu' ? [] : ['--use-angle=gl-egl']
const textCloserToAndroid = ['--font-render-hinting=none']
const chromiumLaunch = { args: [...textCloserToAndroid, ...mapDrawnByTheGraphicsChip] }

const installedOrigin = `http://localhost:${String(installedServerPort)}`
const theInstalledBuilds = installedBuilds
  .map((build) => {
    const mode = installedBuildMode(build)
    const outDir = relative(import.meta.dirname, installedBuildDirectory(build))

    return `pnpm exec vite build --logLevel warn --outDir ${outDir}${mode === undefined ? '' : ` --mode ${mode}`}`
  })
  .join(' && ')
const theInstalledApp = { baseURL: installedOrigin, serviceWorkers: 'allow' as const, colorScheme: 'light' as const }
const oneTestAtATime = { fullyParallel: false, workers: 1, testMatch: 'installed/**/*.spec.ts' }

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${String(port)}`,
    geolocation: genevaBelAir,
    permissions: ['geolocation'],
    locale: 'fr-CH',
    timezoneId: 'Europe/Zurich',
  },
  projects: [
    {
      name: 'light',
      testIgnore: 'installed/**',
      use: { ...devices['Pixel 7'], colorScheme: 'light', launchOptions: chromiumLaunch, serviceWorkers: 'block' },
    },
    {
      name: 'dark',
      testIgnore: 'installed/**',
      use: { ...devices['Pixel 7'], colorScheme: 'dark', launchOptions: chromiumLaunch, serviceWorkers: 'block' },
    },
    {
      name: 'webkit',
      workers: 1,
      testIgnore: 'installed/**',
      grep: new RegExp(`${alsoOnWebkit}(?![\\w-])`),
      use: { ...devices['iPhone 15'], colorScheme: 'light', serviceWorkers: 'block' },
    },
    {
      name: 'webkit-landscape',
      workers: 1,
      testIgnore: 'installed/**',
      grep: new RegExp(alsoOnWebkitTurned),
      use: { ...devices['iPhone 15 landscape'], colorScheme: 'light', serviceWorkers: 'block' },
    },
    {
      name: 'installed',
      ...oneTestAtATime,
      use: { ...devices['Pixel 7'], launchOptions: chromiumLaunch, ...theInstalledApp },
    },
  ],
  webServer: [
    {
      command: `pnpm exec vite --mode e2e --port ${String(port)} --strictPort`,
      url: `http://localhost:${String(port)}`,
      reuseExistingServer: false,
    },
    {
      command: `${theInstalledBuilds} && pnpm exec tsx e2e/installed-server.ts`,
      url: `${installedOrigin}/health`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
