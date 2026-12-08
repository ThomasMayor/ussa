import { t } from '../src/i18n/t.ts'
import { rows } from './announcements.ts'
import { expect, test } from './api-fixtures.ts'
import {
  creditsToggle,
  Licence,
  licenceText,
  licenceToggle,
  openAboutFromTheMenu,
  openCredits,
  openLicence,
  openTheBelAirBoard,
  packagesOnThePhone,
} from './help-about.ts'
import { recordRequests } from './requests.ts'

const partOfTheCredits = '/src/about/credits/'

test.describe('006 « Licences et crédits », loaded at the rider’s request (FR-056a, SC-004)', () => {
  test('an ordinary open and À propos load nothing of it; opening it does, and asks nothing of the API', async ({
    page,
  }) => {
    const recorded = recordRequests(page)
    const creditsRequests = () => recorded.filter(({ url }) => url.includes(partOfTheCredits))
    await openTheBelAirBoard(page)
    await expect(rows(page).first()).toBeVisible()
    await openAboutFromTheMenu(page)
    await expect(creditsToggle(page)).toHaveAttribute('aria-expanded', 'false')
    expect(creditsRequests()).toEqual([])

    const apiRequestsBefore = recorded.filter(({ url }) => url.includes('/v1/')).length
    await openCredits(page)
    expect(creditsRequests().length).toBeGreaterThan(0)
    expect(recorded.filter(({ url }) => url.includes('/v1/'))).toHaveLength(apiRequestsBefore)
  })

  test('it names every package of the phone with its version, and each text opens and closes on its own', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await openAboutFromTheMenu(page)
    await openCredits(page)
    const about = page.locator('main.about-screen')

    for (const { name, version } of packagesOnThePhone) {
      await expect(about.getByText(t('credits.package', { name, version }), { exact: true })).toHaveCount(1)
    }

    await openLicence(page, Licence.MapLibre)
    await expect(licenceText(page, Licence.MapLibre)).toContainText('Copyright (c) 2023, MapLibre contributors')
    await openLicence(page, Licence.Mit)
    await expect(licenceText(page, Licence.Mit)).toContainText('Permission is hereby granted')
    await expect(licenceText(page, Licence.MapLibre)).toBeVisible()
    await licenceToggle(page, Licence.MapLibre).tap()
    await expect(licenceText(page, Licence.MapLibre)).toHaveCount(0)
    await expect(licenceText(page, Licence.Mit)).toBeVisible()
  })

  test('when the part cannot be loaded, the screen says so and a tap tries again', async ({ page }) => {
    await openTheBelAirBoard(page)
    await openAboutFromTheMenu(page)
    await page.route(`**${partOfTheCredits}credits-section.tsx*`, (route) => route.abort('failed'))
    await creditsToggle(page).tap()
    await expect(page.locator('.about-credits-failure')).toContainText(t('about.credits.failed'))

    await page.unroute(`**${partOfTheCredits}credits-section.tsx*`)
    await page.getByRole('button', { name: t('state.action.retry'), exact: true }).tap()
    await expect(creditsToggle(page)).toBeFocused()
    await expect(page.getByRole('heading', { level: 3, name: t('credits.phone.title'), exact: true })).toBeVisible()
  })
})
