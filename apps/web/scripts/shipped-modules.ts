import { resolve } from 'node:path'
import type { Plugin } from 'vite'

export const shippedModulesFile = '.vite/shipped-modules.json'

const stylesheet = /\.css(?:\?|$)/

interface OutputFile {
  type: 'asset' | 'chunk'
  modules?: Readonly<Record<string, { renderedLength: number }>>
  originalFileNames?: readonly string[]
}

export function moduleIdsOf(output: readonly OutputFile[], root: string): string[] {
  const ids = output.flatMap((file) => {
    if (file.type === 'asset') {
      return (file.originalFileNames ?? []).map((name) => resolve(root, name))
    }

    return Object.entries(file.modules ?? {}).flatMap(([id, { renderedLength }]) =>
      renderedLength > 0 || stylesheet.test(id) ? [id] : [],
    )
  })

  return [...new Set(ids)].sort()
}

export function shippedModules(): Plugin {
  let root = ''

  return {
    name: 'shipped-modules',
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    generateBundle(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: shippedModulesFile,
        source: JSON.stringify(moduleIdsOf(Object.values(bundle), root)),
      })
    },
  }
}
