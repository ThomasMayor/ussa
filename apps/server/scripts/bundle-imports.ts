import { builtinModules } from 'node:module'

const staticImport = /^(?:import\b|export\b|\}\s*from\b)[^"'\n]*?["']([^"'\n]+)["'];?$/gm
const dynamicImport = /\bimport\(\s*["']([^"'\n]+)["']\s*\)/g
const builtins = new Set(builtinModules)

function packageName(specifier: string): string {
  const segments = specifier.split('/')
  return specifier.startsWith('@') ? segments.slice(0, 2).join('/') : (segments[0] ?? specifier)
}

function isPackage(specifier: string): boolean {
  return (
    !specifier.startsWith('.') &&
    !specifier.startsWith('/') &&
    !specifier.startsWith('node:') &&
    !builtins.has(specifier)
  )
}

export function importedPackages(bundleSource: string): string[] {
  const specifiers = [...bundleSource.matchAll(staticImport), ...bundleSource.matchAll(dynamicImport)]
    .sort((first, second) => first.index - second.index)
    .flatMap((match) => (match[1] === undefined ? [] : [match[1]]))
  return [...new Set(specifiers.filter(isPackage).map(packageName))]
}

export function bundleImportProblems(bundleSource: string, productionDependencies: readonly string[]): string[] {
  return importedPackages(bundleSource).filter((name) => !productionDependencies.includes(name))
}
