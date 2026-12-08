import type { Locator, Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { holdGeolocation, rows } from './announcements.ts'
import { expect, openActivated, test } from './api-fixtures.ts'
import { brandHeader } from './header.ts'
import { openAboutFromTheMenu, openHelpFromTheMenu, openTheBelAirBoard } from './help-about.ts'
import { boxOf } from './map.ts'
import { openStartFromTheMenu } from './start.ts'
import { setTextSize } from './text-size.ts'

const signature = t('app.signature')
const sand = 'rgb(243, 218, 178)'
const petrol = 'rgb(0, 88, 106)'

function shownSignature(page: Page): Locator {
  return page.locator('#root').getByText(signature)
}

test.describe('006 US7 the identity (FR-041 to FR-045, SC-011, design evaluation rules 33 to 36)', () => {
  test('the brand header shows the name as the wordmark, with the "live" sign, in a band as high as before', async ({
    page,
  }) => {
    await holdGeolocation(page)
    await openActivated(page)
    const name = brandHeader(page).locator('.brand-name')

    await expect(name).toHaveText(t('app.name'))
    await expect(name).toHaveCSS('font-weight', '800')
    await expect(name).toHaveCSS('font-size', '20px')
    await expect(name).toHaveCSS('letter-spacing', '0.4px')
    await expect(name).toHaveCSS('text-transform', 'none')
    await expect(brandHeader(page).locator('.brand-icon')).toBeVisible()
    expect((await boxOf(brandHeader(page))).height).toBe(60)
  })

  test('the signature is on no board, not on the Page d’accueil and not in Aide', async ({ page }) => {
    await openTheBelAirBoard(page)
    await expect(shownSignature(page)).toHaveCount(0)
    await openStartFromTheMenu(page)
    await expect(shownSignature(page)).toHaveCount(0)
    await openHelpFromTheMenu(page)
    await expect(shownSignature(page)).toHaveCount(0)
  })

  test('À propos opens on the icon, the name and the signature, then the version and the origin of the name', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await openAboutFromTheMenu(page)
    const icon = await boxOf(page.locator('.brand-symbol'))
    const name = await boxOf(page.locator('.about-name'))
    const shown = await boxOf(page.locator('.about-signature'))
    const version = await boxOf(page.locator('.about-version'))
    const origin = await boxOf(page.locator('.about-name-block'))

    await expect(shownSignature(page)).toHaveText(signature)
    expect(icon).toMatchObject({ width: 64, height: 64 })
    expect(name.x).toBeGreaterThanOrEqual(icon.x + icon.width + 16)
    expect(shown.y).toBeGreaterThanOrEqual(name.y + name.height)
    expect(version.y).toBeGreaterThanOrEqual(icon.y + icon.height)
    expect(origin.y).toBeGreaterThanOrEqual(version.y + version.height)
    await expect(page.locator('.brand-symbol rect')).toHaveCSS('fill', sand)
    await expect(page.locator('.brand-symbol path')).toHaveCSS('fill', petrol)

    await setTextSize(page, 200)
    const largeIcon = await boxOf(page.locator('.brand-symbol'))
    expect((await boxOf(page.locator('.about-name'))).y).toBeGreaterThanOrEqual(largeIcon.y + largeIcon.height)
  })

  test('the page says in one sentence what the app does', async ({ page }) => {
    await openTheBelAirBoard(page)
    await expect(rows(page).first()).toBeVisible()

    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', t('app.description'))
  })
})
