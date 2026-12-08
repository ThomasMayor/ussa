import type { Page } from '@playwright/test'
import { z } from 'zod'
import { t } from '../../src/i18n/t.ts'
import { rows, stateTitle } from '../announcements.ts'
import { fixtureGeneratedAt, NearbyFixture } from '../api-fixtures.ts'
import { plainpalaisFavourite } from '../favourites.ts'
import { menuControl, menuEntry } from '../header.ts'
import { expect, openActivatedUnderTheWorker, test } from '../installed-control.ts'
import { favouriteOpen, favouriteOpens, favouritesHeading } from '../start.ts'
import { storeFavouritesFromThePage } from '../store.ts'
import { iconFiles, iconPath, IconSymbol, IconUseKind } from '../../scripts/icon-set.ts'
import { bandDark, bandLight, webManifest } from '../../scripts/web-manifest.ts'

const servedManifestSchema = z
  .object({
    name: z.string().min(1),
    start_url: z.string(),
    scope: z.string(),
    display: z.string(),
    icons: z.array(z.object({ src: z.string(), sizes: z.string(), type: z.string(), purpose: z.string() })),
  })
  .loose()

type ServedManifest = z.infer<typeof servedManifestSchema>

async function servedManifest(page: Page): Promise<{ address: string; manifest: ServedManifest }> {
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(href).not.toBeNull()
  const address = new URL(href ?? '', page.url()).href
  const response = await page.request.get(address)
  expect(response.ok()).toBe(true)

  return { address, manifest: servedManifestSchema.parse(await response.json()) }
}

async function loadedSize(page: Page, source: string): Promise<{ width: number; height: number }> {
  return page.evaluate(
    (src) =>
      new Promise<{ width: number; height: number }>((resolve, reject) => {
        const image = new Image()
        image.onload = () => {
          resolve({ width: image.naturalWidth, height: image.naturalHeight })
        }

        image.onerror = () => {
          reject(new Error(`${src} did not load`))
        }

        image.src = src
      }),
    source,
  )
}

async function groundColour(page: Page, source: string): Promise<number[]> {
  return page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    context?.drawImage(image, 0, 0)

    return [...(context?.getImageData(image.naturalWidth / 2, image.naturalHeight / 16, 1, 1).data ?? [])]
  }, source)
}

async function barColour(page: Page): Promise<string | undefined> {
  return page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find(
        (meta) => window.matchMedia(meta.media).matches,
      )?.content,
  )
}

test.describe('004 US2 the app installable (AS-1 to AS-3, FR-006, FR-009, FR-010, research R5)', () => {
  test('the page links the manifest the build writes, which the server answers', async ({ page }) => {
    await openActivatedUnderTheWorker(page)

    const { manifest } = await servedManifest(page)

    expect(manifest).toEqual(webManifest)
  })

  test("the served manifest meets research R5's criteria, on a page the worker controls", async ({ page }) => {
    await openActivatedUnderTheWorker(page)

    const { address, manifest } = await servedManifest(page)
    const scope = new URL(manifest.scope, address).href

    expect(manifest.name).not.toBe('')
    expect(new URL(manifest.start_url, address).href.startsWith(scope)).toBe(true)
    expect(manifest.display).toBe('standalone')
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
    for (const size of [192, 512]) {
      const icon = manifest.icons.find(
        (candidate) => candidate.purpose === 'any' && candidate.sizes === `${String(size)}x${String(size)}`,
      )
      expect(icon?.type, `${String(size)} px`).toBe('image/png')
      expect(await loadedSize(page, icon?.src ?? ''), `${String(size)} px`).toEqual({ width: size, height: size })
    }

    expect(manifest.icons.filter((icon) => icon.purpose === 'maskable')).toHaveLength(1)
  })

  test('every icon of the manifest and of the page loads, at the size it states', async ({ page }) => {
    await openActivatedUnderTheWorker(page)

    for (const file of iconFiles) {
      expect(await loadedSize(page, iconPath(file)), file.name).toEqual({ width: file.size, height: file.size })
    }

    for (const file of iconFiles.filter(({ symbol }) => symbol !== IconSymbol.Mono)) {
      expect(await groundColour(page, iconPath(file)), file.name).toEqual([243, 218, 178, 255])
    }

    const linked = await page
      .locator('link[rel="apple-touch-icon"], link[rel="icon"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    expect(linked).toEqual(
      iconFiles.filter((file) => file.use.kind === IconUseKind.PageLink).map((file) => iconPath(file)),
    )
  })

  test("the page's bar colour follows the theme (AS-2)", async ({ page }) => {
    await openActivatedUnderTheWorker(page)

    expect(await barColour(page)).toBe(bandLight)
    await page.emulateMedia({ colorScheme: 'dark' })
    expect(await barColour(page)).toBe(bandDark)
    await page.emulateMedia({ colorScheme: 'light' })
    expect(await barColour(page)).toBe(bandLight)
  })

  test("opened at the manifest's start address as an installed app, it is already activated and shows the favourites the browser tab stored (AS-3, FR-010)", async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await storeFavouritesFromThePage(page, [plainpalaisFavourite])
    const { address, manifest } = await servedManifest(page)

    const installed = await page.context().newPage()
    await installed.addInitScript(() => {
      const matchMedia = window.matchMedia.bind(window)
      window.matchMedia = (query) => {
        const list = matchMedia(query)
        if (query === '(display-mode: standalone)') {
          Object.defineProperty(list, 'matches', { value: true })
        }

        return list
      }
    })
    await installed.clock.install({ time: new Date(await fixtureGeneratedAt(NearbyFixture.BelAir)) })
    await installed.goto(new URL(manifest.start_url, address).href)

    expect(await installed.evaluate(() => window.matchMedia('(display-mode: standalone)').matches)).toBe(true)
    await expect(rows(installed).first()).toBeVisible()
    await expect(stateTitle(installed, 1, t('state.notActivated.title'))).toHaveCount(0)
    await menuControl(installed).tap()
    await menuEntry(installed, t('favourites.title')).tap()
    await expect(favouritesHeading(installed)).toBeVisible()
    await expect(favouriteOpens(installed)).toHaveCount(1)
    await expect(favouriteOpen(installed, plainpalaisFavourite)).toBeVisible()
  })
})
