import type { Page } from '@playwright/test'
import { replaceWith, openReplaceFromTheBoard, replaceNote } from '../activation.ts'
import { rows } from '../announcements.ts'
import { menuControl } from '../header.ts'
import { expect, openActivatedUnderTheWorker, requestCounts, resetTheTestServer, test } from '../installed-control.ts'
import { mapControl } from '../map.ts'
import { t } from '../../src/i18n/t.ts'

const dataRequests: readonly { method: string; path: string; body?: string }[] = [
  {
    method: 'POST',
    path: '/v1/nearby',
    body: '{"latitude":46.2047,"longitude":6.143,"radiusMeters":400,"hiddenModes":[]}',
  },
  { method: 'GET', path: '/v1/stops/ch%3A1%3Asloid%3A87387/departures' },
  { method: 'POST', path: '/v1/stops/search', body: '{"q":"Bel"}' },
  { method: 'POST', path: '/v1/map-stops', body: '{"south":46.2,"west":6.14,"north":46.21,"east":6.15}' },
  { method: 'GET', path: '/v1/map/tiles/14/8478/5793' },
  { method: 'GET', path: '/health' },
]
const askedAgainToFindAVersion = /^\/(?:sw\.js|workbox-[\w-]+\.js)$/
const dataPath = /^\/(?:v1\/|health$)/

async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        paths.push(new URL(request.url).pathname)
      }
    }

    return paths
  })
}

test.describe('004 the worker never answers a data request (FR-013, FR-014, contracts/service-worker.md)', () => {
  test('on a page the worker controls, no data answer comes from the worker', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    const fromTheWorker: string[] = []
    page.on('response', (response) => {
      if (dataPath.test(new URL(response.url()).pathname) && response.fromServiceWorker()) {
        fromTheWorker.push(new URL(response.url()).pathname)
      }
    })

    for (const asked of dataRequests) {
      await page.evaluate(
        async ({ method, path, body }) => {
          await fetch(path, {
            method,
            ...(body === undefined ? {} : { body }),
            headers: { 'content-type': 'application/json' },
          })
        },
        { method: asked.method, path: asked.path, body: asked.body },
      )
    }

    expect(fromTheWorker).toEqual([])
    const counted = await requestCounts()
    for (const asked of dataRequests) {
      expect(counted.get(decodeURIComponent(asked.path.split('?')[0] ?? '')), asked.path).toBeGreaterThan(0)
    }
  })

  for (const path of ['/health', '/health?from=a-link', '/v1', '/v1/nearby']) {
    test(`a navigation to ${path} shows the server's answer, never the app`, async ({ page }) => {
      await openActivatedUnderTheWorker(page)

      await page.goto(path)

      await expect(menuControl(page)).toHaveCount(0)
      await expect(page.locator('body')).toContainText('"')
    })
  }

  for (const path of ['/fonts/OFL.txt', '/fonts/OFL.txt?from=a-link']) {
    test(`a navigation to the licence text ${path} shows the text, never the app`, async ({ page }) => {
      await openActivatedUnderTheWorker(page)

      await page.goto(path)

      await expect(menuControl(page)).toHaveCount(0)
      await expect(page.locator('body')).toContainText('SIL OPEN FONT LICENSE')
    })
  }

  test("after a session with the map shown, the worker's caches hold no data and no map letters (FR-014)", async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await mapControl(page).tap()
    await expect
      .poll(async () => {
        const asked = [...(await requestCounts()).keys()]
        return (
          asked.some((path) => path.startsWith('/v1/map/tiles/')) &&
          asked.some((path) => path.startsWith('/map-glyphs/'))
        )
      })
      .toBe(true)

    const paths = await cachedPaths(page)

    expect(paths.filter((path) => path.startsWith('/v1/') || path.startsWith('/map-glyphs/'))).toEqual([])
  })

  test('two checks of a new activation in a row both reach the server, and no cache holds one (006 contracts/access-check.md)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await openReplaceFromTheBoard(page)

    for (const [checks, token] of [
      'first-new-token-0123456789abcdefghijkl',
      'second-new-token-0123456789abcdefghij',
    ].entries()) {
      await replaceWith(page, token)
      await expect(replaceNote(page)).toHaveText(t('replace.done'))
      expect((await requestCounts()).get('/v1/access')).toBe(checks + 1)
      await page.getByRole('button', { name: t('replace.backToSettings') }).tap()
      await page.getByRole('button', { name: t('settings.activation.replace') }).tap()
    }

    expect((await cachedPaths(page)).filter((path) => path.startsWith('/v1'))).toEqual([])
  })

  test("the worker's caches hold the page, the app's script, the map's script and its worker, the styles and the fonts (research R4, FR-016)", async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)

    const paths = await cachedPaths(page)

    expect(paths).toContain('/index.html')
    expect(paths.some((path) => /^\/assets\/app-[\w-]+\.js$/.test(path))).toBe(true)
    expect(paths.some((path) => /^\/assets\/map-entry-[\w-]+\.js$/.test(path))).toBe(true)
    expect(paths.some((path) => /^\/assets\/maplibre-gl-worker-[\w-]+\.mjs$/.test(path))).toBe(true)
    expect(paths.some((path) => /^\/assets\/app-[\w-]+\.css$/.test(path))).toBe(true)
    expect(paths.filter((path) => /^\/fonts\/[\w-]+\.woff2$/.test(path)).length).toBeGreaterThan(0)
  })

  test('a second open with network asks the server for none of the files the phone keeps (SC-009, FR-027)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await resetTheTestServer()

    await page.reload()
    await expect(rows(page).first()).toBeVisible()

    const asked = [...(await requestCounts()).keys()]
    expect(asked.filter((path) => !askedAgainToFindAVersion.test(path) && !dataPath.test(path))).toEqual([])
  })

  test("the worker is registered only after the page's load (FR-011)", async ({ page }) => {
    await page.addInitScript(() => {
      const mark = (name: string) => {
        sessionStorage.setItem('registration-marks', `${sessionStorage.getItem('registration-marks') ?? ''}${name} `)
      }

      window.addEventListener('load', () => {
        mark('load')
      })

      const register = navigator.serviceWorker.register.bind(navigator.serviceWorker)
      navigator.serviceWorker.register = (...parameters) => {
        mark('register')
        return register(...parameters)
      }
    })

    await page.goto('/')
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()) !== undefined)

    expect(await page.evaluate(() => sessionStorage.getItem('registration-marks'))).toBe('load register ')
  })
})
