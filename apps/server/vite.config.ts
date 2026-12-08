import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    ssr: 'src/main.ts',
    outDir: 'dist',
    emptyOutDir: true,
    target: 'node26',
  },
  ssr: {
    noExternal: ['@nearby-departures/core', '@nearby-departures/ojp', 'fast-xml-parser', 'fast-xml-validator', 'qr'],
  },
})
