import { readClientStore } from '@nearby-departures/core'
import type { Locator, Page, Route } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { clientStoreKey } from '../src/platform/device-store.ts'
import { rows } from './announcements.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard } from './api-fixtures.ts'
import { menuEntry, nearbyHeaderSearch, openTheMenu } from './header.ts'

export const newAccessToken = 'e2e-new-token-0123456789abcdefghijklmn'

export const unauthorised = {
  status: 401,
  body: { error: { code: 'Unauthorized', message: 'Unauthorized' } },
}

export function activationField(page: Page): Locator {
  return page.getByRole('textbox', { name: t('activation.field.label'), exact: true })
}

export function activateControl(page: Page): Locator {
  return page.getByRole('button', { name: t('activation.confirm'), exact: true })
}

export function replaceField(page: Page): Locator {
  return page.getByRole('textbox', { name: t('replace.field.label'), exact: true })
}

export function replaceNote(page: Page): Locator {
  return page.locator('.activation-note')
}

export function openedLinkBand(page: Page): Locator {
  return page.locator('.opened-link-band')
}

export function keptSentence(): string {
  return t('replace.kept', { app: t('app.name') })
}

export async function activationLinkOf(page: Page, token: string): Promise<string> {
  return `${await page.evaluate(() => window.location.origin)}/#token=${token}`
}

export async function storedText(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), clientStoreKey)
}

export async function storedToken(page: Page): Promise<string | undefined> {
  const text = await storedText(page)

  return readClientStore(text === null ? undefined : JSON.parse(text)).accessToken
}

export async function copyInThePage(page: Page, text: string): Promise<void> {
  await page.evaluate((copied) => {
    const source = document.createElement('textarea')
    source.id = 'copied-by-the-test'
    source.value = copied
    document.body.append(source)
    source.select()
  }, text)
  await page.keyboard.press('Control+C')
  await page.evaluate(() => {
    document.querySelector('#copied-by-the-test')?.remove()
  })
}

export async function activateWith(page: Page, text: string): Promise<void> {
  await activationField(page).fill(text)
  await activateControl(page).tap()
}

export async function replaceWith(page: Page, text: string): Promise<void> {
  await replaceField(page).fill(text)
  await page.getByRole('button', { name: t('replace.confirm'), exact: true }).tap()
}

export interface AccessChecks {
  tokens: (string | null)[]
}

export async function answerAccessChecks(page: Page, answer: (route: Route) => Promise<void>): Promise<AccessChecks> {
  const checks: AccessChecks = { tokens: [] }
  await page.route('**/v1/access', async (route) => {
    checks.tokens.push(await route.request().headerValue('authorization'))
    await answer(route)
  })

  return checks
}

export function acceptTheToken(route: Route): Promise<void> {
  return route.fulfill({ status: 204, headers: { 'cache-control': 'no-store' } })
}

export function refuseTheToken(route: Route): Promise<void> {
  return route.fulfill({ status: unauthorised.status, json: unauthorised.body })
}

export async function openTheRefusedBoard(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await page.route('**/v1/nearby', async (route) => {
    const token = await route.request().headerValue('authorization')
    if (token === `Bearer ${newAccessToken}`) {
      await route.fallback()
    } else {
      await refuseTheToken(route)
    }
  })
  await openActivated(page)
  await expect(page.locator('.state-title')).toHaveText(t('state.notActivated.refused.title'))
}

export async function openTheRefusedSearch(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await page.route('**/v1/stops/search', refuseTheToken)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
  await nearbyHeaderSearch(page).tap()
  await page.getByRole('searchbox', { name: t('search.placeholder') }).fill('plainp')
  await expect(page.locator('.state-title')).toHaveText(t('search.failed.title'))
  await expect(activationField(page)).toBeVisible()
}

export async function openReplaceFromTheBoard(page: Page): Promise<void> {
  await openTheMenu(page)
  await menuEntry(page, t('settings.title')).tap()
  await page.getByRole('button', { name: t('settings.activation.replace'), exact: true }).tap()
  await expect(page.getByRole('heading', { level: 1, name: t('settings.activation.replace') })).toBeFocused()
}

export async function openReplace(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
  await openReplaceFromTheBoard(page)
}

export async function openTheActivatedAppWithALink(page: Page, token: string): Promise<void> {
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
  await page.goto('about:blank')
  await page.goto(`/#token=${token}`)
}
