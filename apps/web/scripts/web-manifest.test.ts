import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { appName } from '../src/app-name.ts'
import { publicIconsPath } from './icon-drawing.ts'
import { iconFiles, IconLink, iconPath, iconSizes, IconUseKind } from './icon-set.ts'
import { pngSizeOf } from './png-image.ts'
import { attributesOf } from './symbol-drawing.ts'
import { webManifest } from './web-manifest.ts'

const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const page = readFileSync(join(webRoot, 'index.html'), 'utf8')
const baseStyles = readFileSync(join(webRoot, 'src', 'styles', 'base.css'), 'utf8')

function bandToken(): { light: string; dark: string } {
  const [, light, dark] = /--band:\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\)/i.exec(baseStyles) ?? []
  if (light === undefined || dark === undefined) {
    throw new Error('--band is not a light-dark() pair of base.css')
  }

  return { light: light.toLowerCase(), dark: dark.toLowerCase() }
}

function pageTags(tag: string): Record<string, string>[] {
  return [...page.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))].map(([, attributes]) =>
    attributesOf(attributes ?? ''),
  )
}

describe('004 the web manifest (T057, data model "The web manifest", FR-006, FR-009, FR-010)', () => {
  it('names the app from src/app-name.ts', () => {
    expect(webManifest.name).toBe(appName)
    expect(webManifest.short_name).toBe(appName)
  })

  it('gives the one address the browser page already uses as id, start and scope, and opens standalone in French', () => {
    expect(webManifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone', lang: 'fr' })
  })

  it("takes the opening screen's and the bar's colour from --band, light value (design evaluation rule 14)", () => {
    expect(webManifest.theme_color).toBe(bandToken().light)
    expect(webManifest.background_color).toBe(bandToken().light)
  })

  it('names the four icons of the set, each a path from the root to a file of that size', () => {
    expect(webManifest.icons?.map(({ src, sizes, type }) => ({ src, sizes, type }))).toEqual(
      iconFiles
        .filter((file) => file.use.kind === IconUseKind.Manifest)
        .map((file) => ({ src: iconPath(file), sizes: iconSizes(file), type: 'image/png' })),
    )
    expect(webManifest.icons?.map((icon) => icon.purpose)).toEqual(['any', 'any', 'maskable', 'monochrome'])

    for (const icon of webManifest.icons ?? []) {
      const name = icon.src.replace(/^\/icons\//, '')
      expect(icon.src).toMatch(/^\/icons\/[\w-]+\.png$/)
      expect(existsSync(join(publicIconsPath, name)), icon.src).toBe(true)
      const { width, height } = pngSizeOf(readFileSync(join(publicIconsPath, name)))
      expect(`${String(width)}x${String(height)}`, icon.src).toBe(icon.sizes)
    }
  })

  it("sets the page's bar colour to --band in each theme", () => {
    const themeColours = pageTags('meta').filter((meta) => meta.name === 'theme-color')

    expect(themeColours).toEqual([
      { name: 'theme-color', content: bandToken().light, media: '(prefers-color-scheme: light)' },
      { name: 'theme-color', content: bandToken().dark, media: '(prefers-color-scheme: dark)' },
    ])
  })

  it('links the touch icon and the tab icon of the set, outside the manifest', () => {
    const links = pageTags('link').filter((link) => link.rel === IconLink.TouchIcon || link.rel === IconLink.TabIcon)

    expect(links).toEqual(
      iconFiles.flatMap((file) =>
        file.use.kind === IconUseKind.PageLink
          ? [{ rel: file.use.rel, href: iconPath(file), sizes: iconSizes(file), type: 'image/png' }]
          : [],
      ),
    )
  })
})
