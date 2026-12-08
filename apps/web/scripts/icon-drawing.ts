import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IconFile } from './icon-set.ts'
import type { SymbolDrawing } from './symbol-drawing.ts'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export const iconDesignPath = join(repositoryRoot, 'docs', 'design', 'brand', 'icons.svg')
export const referenceDrawingPath = join(repositoryRoot, 'docs', 'design', '006', 'Logo 006.dc.html')
export const publicIconsPath = join(repositoryRoot, 'apps', 'web', 'public', 'icons')
export const referenceSymbol = 'd5c'

export function iconDocumentOf(file: IconFile, drawing: SymbolDrawing): string {
  const { x, y, side } = file.crop
  const viewBox = `${String(x)} ${String(y)} ${String(side)} ${String(side)}`
  const size = String(file.size)
  const corners =
    file.cornerRadiusOfSide === undefined
      ? ''
      : `<clipPath id="corners"><rect x="${String(x)}" y="${String(y)}" width="${String(side)}" height="${String(side)}" rx="${String(side * file.cornerRadiusOfSide)}"/></clipPath>`
  const clip = file.cornerRadiusOfSide === undefined ? '' : ' clip-path="url(#corners)"'

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size}" height="${size}"><defs>${corners}</defs><g${clip}>${drawing.body}</g></svg>`
}
