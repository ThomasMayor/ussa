import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect } from './api-fixtures.ts'

const mended = 'e2eMended'

interface FailingPart {
  module: string
  exported: string
}

export const aboutScreenPart: FailingPart = { module: '/src/about/about-screen.tsx', exported: 'AboutScreen' }
export const boardScreenPart: FailingPart = { module: '/src/board/board-screen.tsx', exported: 'BoardScreen' }
export const lineScreenPart: FailingPart = { module: '/src/line/line-screen.tsx', exported: 'LineScreen' }
export const shellPart: FailingPart = { module: '/src/app/update-message.tsx', exported: 'UpdateMessage' }
export const storagePart: FailingPart = { module: '/src/storage/client-store.ts', exported: 'openClientStorage' }
export const appPart: FailingPart = { module: '/src/app/app.tsx', exported: 'App' }

export async function makeFail(page: Page, { module, exported }: FailingPart): Promise<void> {
  await page.route(
    (url) => url.pathname === module,
    async (route) => {
      const response = await route.fetch()
      const source = await response.text()
      const declared = new RegExp(`export (async )?function ${exported}\\(`)
      if (!declared.test(source)) {
        throw new Error(`${module} does not declare ${exported} as expected`)
      }

      const real = source.replace(declared, `$1function real${exported}(`)
      const failing = `export function ${exported}(...given) {
        if (Reflect.get(window, '${mended}') !== true) { throw new Error('a secret technical text') }
        return real${exported}(...given)
      }`
      await route.fulfill({ response, body: `${real}\n${failing}` })
    },
  )
}

export async function mendTheApp(page: Page): Promise<void> {
  await page.evaluate((name) => {
    Reflect.set(window, name, true)
  }, mended)
}

export async function breakTheApp(page: Page): Promise<void> {
  await page.evaluate((name) => {
    Reflect.set(window, name, false)
  }, mended)
}

export function errorTitle(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('state.internalError.title', { app: t('app.name') }) })
}

export function startErrorTitle(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('state.internalError.start.title', { app: t('app.name') }) })
}

export function startFallback(page: Page): Locator {
  return page.locator('main.start-fallback')
}

export async function openTheFailingAbout(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('menu.open'), exact: true }).tap()
  await page.getByRole('button', { name: t('about.title'), exact: true }).tap()
  await expect(errorTitle(page)).toBeVisible()
}
