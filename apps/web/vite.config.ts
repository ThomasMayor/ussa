import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import { installedVersionOfMode } from './scripts/installed-mode.ts'
import { onRequestPartOf } from './scripts/on-request-parts.ts'
import { pageTexts } from './scripts/page-texts.ts'
import { precacheIntegrity } from './scripts/precache-integrity.ts'
import { shippedModules } from './scripts/shipped-modules.ts'
import { webManifest } from './scripts/web-manifest.ts'

const localServer = 'http://localhost:3000'
export const endToEndMode = 'e2e'

export const preactAliases = [
  { find: /^react$/, replacement: 'preact/compat' },
  { find: /^react-dom$/, replacement: 'preact/compat' },
  { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
]

const codeLoadedWithTheMap =
  /maplibre-gl|src\/map\/(map-entry|map-body|map-view|map-view-model|map-rider-layer|map-stop-layer|map-camera|marker-motion|marker-glide|follow-state|choose-point|map-style|map-theme|map-options|map-obstacle|map-markers|compass|map-load-state|map-stops-query)\./

const installedTestVersionDouble = {
  find: /^\.\/app-version\.ts$/,
  replacement: fileURLToPath(new URL('./e2e/installed-app-version.ts', import.meta.url)),
}

function installedTestBuildOf(version: string | undefined) {
  return version === undefined
    ? { resolve: { alias: preactAliases } }
    : {
        resolve: { alias: [...preactAliases, installedTestVersionDouble] },
        define: { installedTestVersion: JSON.stringify(version) },
      }
}

const integrity = precacheIntegrity()

export default defineConfig(({ mode }) => ({
  ...installedTestBuildOf(installedVersionOfMode(mode)),
  plugins: [
    integrity.plugin,
    shippedModules(),
    pageTexts(),
    VitePWA({
      strategies: 'generateSW',
      registerType: 'prompt',
      injectRegister: false,
      manifest: webManifest,
      includeManifestIcons: false,
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,woff2,png,svg}'],
        globIgnores: ['map-glyphs/**'],
        dontCacheBustURLsMatching: /^assets\//,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/v1(?:[/?]|$)/, /^\/health(?:[/?]|$)/, /^\/map-glyphs\//, /\.txt(?:\?|$)/],
        cleanupOutdatedCaches: true,
        manifestTransforms: [integrity.manifestTransform],
      },
    }),
  ],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  server: mode === endToEndMode ? {} : { proxy: { '/v1': localServer, '/health': localServer } },
  build: {
    outDir: 'dist',
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'app', test: (id) => !codeLoadedWithTheMap.test(id) && onRequestPartOf(id) === undefined }],
        },
      },
      onLog(level, log, handler) {
        if (log.code !== 'MODULE_LEVEL_DIRECTIVE') {
          handler(level, log)
        }
      },
    },
  },
}))
