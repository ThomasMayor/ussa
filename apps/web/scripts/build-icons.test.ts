import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appName } from '../src/app-name.ts'
import {
  iconDesignPath,
  iconDocumentOf,
  publicIconsPath,
  referenceDrawingPath,
  referenceSymbol,
} from './icon-drawing.ts'
import { type IconFile, IconLink, IconPurpose, IconSymbol, IconUseKind, iconFiles } from './icon-set.ts'
import { type Pixel, pngImageOf, pngSizeOf } from './png-image.ts'
import { differencesBetween, drawingElementsOf, symbolOf } from './symbol-drawing.ts'

const iconDesign = readFileSync(iconDesignPath, 'utf8')
const d5c = symbolOf(readFileSync(referenceDrawingPath, 'utf8'), referenceSymbol, 'Logo 006.dc.html')
const sand = opaqueColourOf('#F3DAB2')
const petrol = opaqueColourOf('#00586A')

function opaqueColourOf(hex: string): Pixel {
  const channel = (start: number) => Number.parseInt(hex.slice(start, start + 2), 16)

  return { red: channel(1), green: channel(3), blue: channel(5), alpha: 255 }
}

function near(pixel: Pixel, colour: Pixel): boolean {
  return [
    pixel.red - colour.red,
    pixel.green - colour.green,
    pixel.blue - colour.blue,
    pixel.alpha - colour.alpha,
  ].every((difference) => Math.abs(difference) <= 3)
}

function pixelAtSymbolPoint(file: IconFile, x: number, y: number): Pixel {
  const scale = file.size / file.crop.side

  return builtImage(file).pixelAt(Math.round((x - file.crop.x) * scale), Math.round((y - file.crop.y) * scale))
}

const sampledPoints = [
  { x: 20, y: 20, colour: sand, part: 'ground' },
  { x: 41, y: 62, colour: petrol, part: 'left arm' },
  { x: 65.5, y: 55, colour: petrol, part: 'right arm' },
  { x: 53.2, y: 78, colour: petrol, part: 'bowl' },
  { x: 53.2, y: 60, colour: sand, part: 'counter' },
  { x: 55.1, y: 32.39, colour: petrol, part: 'point' },
  { x: 41, y: 50, colour: sand, part: 'above the cut' },
  { x: 65.5, y: 50, colour: petrol, part: 'inside the right arm' },
]
const inTheMiddleOfAPart = new Set(['left arm', 'point', 'bowl'])
const launcherSafeRadiusOfWidth = 0.4

function fileNamed(name: string): IconFile {
  const file = iconFiles.find((candidate) => candidate.name === name)
  if (file === undefined) {
    throw new Error(`No icon file ${name}`)
  }

  return file
}

function builtImage(file: IconFile) {
  return pngImageOf(readFileSync(join(publicIconsPath, file.name)))
}

function cornerPixels(file: IconFile): Pixel[] {
  const image = builtImage(file)
  const last = file.size - 1

  return [image.pixelAt(0, 0), image.pixelAt(last, 0), image.pixelAt(0, last), image.pixelAt(last, last)]
}

describe('the icon set cut from the symbol D5c (006 T082, FR-045, design evaluation rules 37 to 39)', () => {
  it('reads the delivered drawing, and the validated one it must equal', () => {
    expect(iconDesignPath.endsWith('docs/design/brand/icons.svg')).toBe(true)
    expect(referenceDrawingPath.endsWith('docs/design/006/Logo 006.dc.html')).toBe(true)
    expect(referenceSymbol).toBe('d5c')
  })

  it('finds the three symbols of the design file', () => {
    for (const symbol of [IconSymbol.Icon, IconSymbol.Small, IconSymbol.Mono]) {
      expect(symbolOf(iconDesign, symbol, 'icons.svg').viewBox).toBe('0 0 108 108')
    }
  })

  it('fails loudly when a symbol is gone from the design file', () => {
    const withoutTheSmallDrawing = iconDesign.replace('id="icon-small"', 'id="something-else"')

    expect(() => symbolOf(withoutTheSmallDrawing, IconSymbol.Small, 'icons.svg')).toThrow(
      'The symbol "icon-small" is missing from icons.svg',
    )
  })

  it('draws D5c in its three elements, with no difference, in the icon and in the tab icon', () => {
    for (const symbol of [IconSymbol.Icon, IconSymbol.Small]) {
      const drawing = symbolOf(iconDesign, symbol, 'icons.svg')

      expect(drawingElementsOf(drawing).map(({ tag }) => tag)).toEqual(['rect', 'path', 'circle'])
      expect(differencesBetween(drawing, d5c)).toEqual([])
    }
  })

  it('draws the same u and the same point in the one-colour icon, in black and without the ground', () => {
    const mono = symbolOf(iconDesign, IconSymbol.Mono, 'icons.svg')
    const black = (drawing: string) => drawing.replaceAll(/#00586A/gi, '#000000').replace(/<rect[^>]*><\/rect>/, '')

    expect(differencesBetween(mono, { ...d5c, body: black(d5c.body) })).toEqual([])
  })

  it('cuts the one-colour and the tab icons from D5c too', () => {
    const mono = fileNamed('icon-mono-512.png')
    const tab = fileNamed('icon-32.png')

    for (const { x, y, colour, part } of sampledPoints) {
      expect(pixelAtSymbolPoint(mono, x, y).alpha, `mono ${part}`).toBe(colour === petrol ? 255 : 0)
    }

    for (const { x, y, colour, part } of sampledPoints.filter((point) => inTheMiddleOfAPart.has(point.part))) {
      expect(near(pixelAtSymbolPoint(tab, x, y), colour), `tab ${part}`).toBe(true)
    }
  })

  it('tells a drawing that is no longer D5c', () => {
    const changed = (from: string, to: string) => {
      expect(iconDesign).toContain(from)

      return differencesBetween(symbolOf(iconDesign.replace(from, to), IconSymbol.Icon, 'icons.svg'), d5c)
    }

    expect(changed('cx="55.1"', 'cx="54"')).toEqual(['element 2 cx: 54 ≠ 55.1'])
    expect(changed('fill="#F3DAB2"', 'fill="#FFFFFF"')).toEqual(['element 0 fill: #ffffff ≠ #f3dab2'])
    expect(changed('fill="#00586A"', 'fill="#003645"')).toEqual(['element 1 fill: #003645 ≠ #00586a'])
    expect(changed('viewBox="0 0 108 108"', 'viewBox="0 0 100 100"')).toEqual(['viewBox 0 0 100 100 ≠ 0 0 108 108'])
  })

  it('tells an element added to the drawing, a name written into it or a moved group (004 rule 13)', () => {
    const named = symbolOf(
      iconDesign.replace('</symbol>', `<text x="10" y="100">${appName}</text></symbol>`),
      IconSymbol.Icon,
      'icons.svg',
    )
    const grouped = symbolOf(
      iconDesign.replace(
        '<symbol id="icon" viewBox="0 0 108 108">',
        '<symbol id="icon" viewBox="0 0 108 108"><g transform="scale(2)">',
      ),
      IconSymbol.Icon,
      'icons.svg',
    )

    expect(differencesBetween(named, d5c)).toEqual(['4 elements ≠ 3'])
    expect(differencesBetween(grouped, d5c)).toEqual(['4 elements ≠ 3'])
  })

  it('draws each part of D5c in its colour where the symbol puts it, in the any, maskable and touch icons', () => {
    for (const name of ['icon-512.png', 'icon-maskable-512.png', 'icon-192.png', 'apple-touch-icon.png']) {
      const file = fileNamed(name)

      for (const { x, y, colour, part } of sampledPoints) {
        expect(near(pixelAtSymbolPoint(file, x, y), colour), `${name} ${part}`).toBe(true)
      }
    }
  })

  it('lists one file per use of the data model: four manifest icons and two page links', () => {
    expect(iconFiles.map(({ name, size, use }) => ({ name, size, use }))).toEqual([
      { name: 'icon-192.png', size: 192, use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Any } },
      { name: 'icon-512.png', size: 512, use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Any } },
      { name: 'icon-maskable-512.png', size: 512, use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Maskable } },
      { name: 'icon-mono-512.png', size: 512, use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Monochrome } },
      { name: 'apple-touch-icon.png', size: 180, use: { kind: IconUseKind.PageLink, rel: IconLink.TouchIcon } },
      { name: 'icon-32.png', size: 32, use: { kind: IconUseKind.PageLink, rel: IconLink.TabIcon } },
    ])
  })

  it('cuts each file from its symbol with its crop, and rounds the corners it names', () => {
    const anyIcon = fileNamed('icon-512.png')
    const document = iconDocumentOf(anyIcon, symbolOf(iconDesign, anyIcon.symbol, 'icons.svg'))

    expect(document).toContain('viewBox="8 8 92 92" width="512" height="512"')
    expect(document).toContain('<rect x="8" y="8" width="92" height="92" rx="20.24"/>')
    expect(iconDocumentOf(fileNamed('icon-maskable-512.png'), d5c)).not.toContain('clip-path')
  })

  it('holds in public/icons exactly the listed files, each of the size it states', () => {
    expect(existsSync(publicIconsPath)).toBe(true)
    expect(readdirSync(publicIconsPath).sort()).toEqual(iconFiles.map((file) => file.name).sort())

    for (const file of iconFiles) {
      const statedInTheName = /-(\d+)\.png$/.exec(file.name)?.[1]
      expect(pngSizeOf(readFileSync(join(publicIconsPath, file.name))), file.name).toEqual({
        width: file.size,
        height: file.size,
      })
      if (statedInTheName !== undefined) {
        expect(Number(statedInTheName), file.name).toBe(file.size)
      }
    }
  })

  it('keeps the maskable drawing inside the centred circle whose radius is 40 % of the width', () => {
    const file = fileNamed('icon-maskable-512.png')
    const image = builtImage(file)
    const centre = (file.size - 1) / 2
    const safeRadius = launcherSafeRadiusOfWidth * file.size
    const drawnOutside: string[] = []

    for (let y = 0; y < file.size; y += 1) {
      for (let x = 0; x < file.size; x += 1) {
        if (Math.hypot(x - centre, y - centre) > safeRadius && !isGround(image.pixelAt(x, y))) {
          drawnOutside.push(`${String(x)},${String(y)}`)
        }
      }
    }

    expect(drawnOutside).toEqual([])
    expect(near(pixelAtSymbolPoint(file, 55.1, 32.39), petrol)).toBe(true)
  })

  it('leaves the rounded corners of the "any" and tab icons transparent, and the touch icon opaque', () => {
    for (const name of ['icon-192.png', 'icon-512.png', 'icon-32.png']) {
      expect(
        cornerPixels(fileNamed(name)).map((pixel) => pixel.alpha),
        name,
      ).toEqual([0, 0, 0, 0])
    }

    expect(cornerPixels(fileNamed('apple-touch-icon.png'))).toEqual([sand, sand, sand, sand])
    expect(cornerPixels(fileNamed('icon-maskable-512.png'))).toEqual([sand, sand, sand, sand])
  })

  it('draws the one-colour icon in black on a transparent ground', () => {
    const file = fileNamed('icon-mono-512.png')
    const image = builtImage(file)
    const drawn: Pixel[] = []

    for (let y = 0; y < file.size; y += 4) {
      for (let x = 0; x < file.size; x += 4) {
        const pixel = image.pixelAt(x, y)
        if (pixel.alpha > 0) {
          drawn.push(pixel)
        }
      }
    }

    expect(cornerPixels(file).map((pixel) => pixel.alpha)).toEqual([0, 0, 0, 0])
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn.every((pixel) => pixel.red === 0 && pixel.green === 0 && pixel.blue === 0)).toBe(true)
  })
})

function isGround(pixel: Pixel): boolean {
  return pixel.red === sand.red && pixel.green === sand.green && pixel.blue === sand.blue && pixel.alpha === 255
}
