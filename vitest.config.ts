import { defineConfig } from 'vitest/config'
import { preactAliases } from './apps/web/vite.config.ts'

export default defineConfig({
  test: {
    projects: [
      'packages/core',
      'packages/ojp',
      'apps/server',
      { test: { name: 'tooling', root: 'tooling', include: ['test/**/*.test.mjs'] } },
      {
        resolve: { alias: preactAliases },
        oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
        test: {
          name: '@nearby-departures/web',
          root: 'apps/web',
          include: ['test/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
          environment: 'jsdom',
          css: { include: [/src\/styles\/.+\.css/] },
          setupFiles: ['test/support/preact-frames.ts', 'test/support/browser-motion.ts'],
          server: { deps: { inline: ['@tanstack/react-query'] } },
        },
      },
    ],
  },
})
