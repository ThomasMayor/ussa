import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { z } from 'zod'
import { licenceGroupsOf, licenceTextTitle } from '../src/about/credits/licence-groups.ts'
import type { TranslationKey } from '../src/i18n/fr.ts'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { menuEntry, openTheMenu } from './header.ts'

export enum AuthorLink {
  GitHub = 'GitHub',
  LinkedIn = 'LinkedIn',
}

export const authorLinks = [AuthorLink.GitHub, AuthorLink.LinkedIn]

export function authorLinkUrl(link: AuthorLink): string {
  switch (link) {
    case AuthorLink.GitHub:
      return 'https://github.com/ThomasMayor'
    case AuthorLink.LinkedIn:
      return 'https://www.linkedin.com/in/thomasmayor/'
    default:
      return never(link)
  }
}

function authorLinkName(link: AuthorLink): string {
  switch (link) {
    case AuthorLink.GitHub:
      return t('about.link.name', {
        link: t('about.link.github'),
        address: 'github.com/ThomasMayor',
        outside: t('about.link.outside'),
      })
    case AuthorLink.LinkedIn:
      return t('about.link.name', {
        link: t('about.link.linkedin'),
        address: 'linkedin.com/in/thomasmayor',
        outside: t('about.link.outside'),
      })
    default:
      return never(link)
  }
}

export function authorLink(page: Page, link: AuthorLink): Locator {
  return page.locator('main.about-screen').getByRole('link', { name: authorLinkName(link), exact: true })
}

export enum Licence {
  Agpl = 'Agpl',
  Ofl = 'Ofl',
  Mit = 'Mit',
  MapLibre = 'MapLibre',
}

export const licences = [Licence.Agpl, Licence.Ofl, Licence.Mit, Licence.MapLibre]

const creditedPackageSchema = z.object({
  name: z.string(),
  version: z.string(),
  licences: z.array(z.string()),
  holders: z.array(z.string()),
  text: z.number(),
})

export const packagesOnThePhone = z
  .object({ phone: z.array(creditedPackageSchema) })
  .parse(
    JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'src', 'about', 'credits', 'licence-inventory.json'), 'utf8'),
    ),
  ).phone

function titleOfTheTextOf(packageName: string): string {
  const group = licenceGroupsOf(packagesOnThePhone).find(({ packages }) =>
    packages.some(({ name }) => name === packageName),
  )

  if (group === undefined) {
    throw new Error(`${packageName} is not in the licence inventory`)
  }

  return licenceTextTitle(group)
}

export function licenceTitle(licence: Licence): string {
  switch (licence) {
    case Licence.Agpl:
      return t('credits.text.agpl')
    case Licence.Ofl:
      return t('credits.text.ofl')
    case Licence.Mit:
      return titleOfTheTextOf('preact')
    case Licence.MapLibre:
      return titleOfTheTextOf('maplibre-gl')
    default:
      return never(licence)
  }
}

export function licenceToggle(page: Page, licence: Licence): Locator {
  return page.locator('main.about-screen').getByRole('button', { name: licenceTitle(licence), exact: true })
}

export function licenceText(page: Page, licence: Licence): Locator {
  return page.locator('main.about-screen pre.about-licence-text').and(page.getByLabel(licenceTitle(licence)))
}

export function creditsToggle(page: Page): Locator {
  return page
    .getByRole('heading', { level: 2, name: t('about.credits.title'), exact: true })
    .getByRole('button', { name: t('about.credits.title'), exact: true })
}

const helpChapterTitleKeys = [
  'help.essentials.title',
  'help.start.title',
  'help.nearby.title',
  'help.row.title',
  'help.line.title',
  'help.freshness.title',
  'help.byStop.title',
  'help.map.title',
  'help.places.title',
  'help.stop.title',
  'help.search.title',
  'help.favourites.title',
  'help.menu.title',
  'help.settings.title',
  'help.states.title',
  'help.homeScreen.title',
  'help.phone.title',
  'help.about.title',
] as const satisfies readonly TranslationKey[]

export const helpChapterTitles: readonly string[] = helpChapterTitleKeys.map((key) => t(key))
export const rowChapterTitle = t('help.row.title')
export const freshnessChapterTitle = t('help.freshness.title')
export const lineChapterTitle = t('help.line.title')
export const mapChapterTitle = t('help.map.title')
export const placesChapterTitle = t('help.places.title')
export const stateCardsChapterTitle = t('help.states.title')

export function helpHeading(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('help.title'), exact: true })
}

export function aboutHeading(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('about.title'), exact: true })
}

export function helpChapterHeadings(page: Page): Locator {
  return page.locator('main.help-screen').getByRole('heading', { level: 2 })
}

export function helpChapterToggles(page: Page): Locator {
  return helpChapterHeadings(page).getByRole('button')
}

function helpChapter(page: Page, title: string): Locator {
  return page
    .locator('main.help-screen section.help-chapter')
    .filter({ has: page.getByRole('heading', { level: 2, name: title, exact: true }) })
}

export function helpChapterToggle(page: Page, title: string): Locator {
  return helpChapter(page, title).getByRole('heading', { level: 2 }).getByRole('button')
}

export function helpChapterBody(page: Page, title: string): Locator {
  return helpChapter(page, title).locator('.help-chapter-body')
}

export function helpChapterTerm(page: Page, title: string, term: string): Locator {
  return helpChapterBody(page, title).getByRole('heading', { level: 3, name: term, exact: true })
}

const liveExampleNames: readonly (readonly [string, readonly string[]])[] = [
  [t('help.start.title'), [t('help.sample.start.name')]],
  [t('help.nearby.title'), [t('help.sample.nearbyHeader.name'), t('help.sample.lineActions.name')]],
  [t('help.row.title'), [t('help.sample.row.name'), t('help.sample.times.name')]],
  [t('help.line.title'), [t('help.sample.line.name')]],
  [t('help.freshness.title'), [t('help.sample.ages.name'), t('help.sample.banner.name')]],
  [t('help.byStop.title'), [t('help.sample.stopGroup.name', { byStop: t('board.view.byStop') })]],
  [t('help.map.title'), [t('help.sample.legend.name')]],
  [t('help.places.title'), [t('help.sample.band.name'), t('help.sample.place.name', { edit: t('favourites.edit') })]],
  [t('help.stop.title'), [t('help.sample.stopHeader.name')]],
  [t('help.search.title'), [t('help.sample.searchResult.name')]],
  [t('help.favourites.title'), [t('help.sample.favouritesEditing.name', { edit: t('favourites.edit') })]],
  [t('help.menu.title'), [t('help.sample.menu.name', { settings: t('settings.title') })]],
  [t('help.settings.title'), [t('help.sample.settings.name', { settings: t('settings.title') })]],
  [t('help.states.title'), [t('help.sample.states.name')]],
  [t('help.homeScreen.title'), [t('help.sample.update.name')]],
]

export function helpExampleNamesByChapter(): readonly (readonly [string, readonly string[]])[] {
  return liveExampleNames.map(([title, names]) => [title, names.map((caption) => t('help.example.name', { caption }))])
}

export function helpExamples(page: Page): Locator {
  return page.locator('main.help-screen figure.help-example')
}

export function helpExample(
  page: Page,
  sampleNameKey: 'help.sample.times.name' | 'help.sample.ages.name' | 'help.sample.legend.name',
): Locator {
  return page.getByRole('figure', { name: t('help.example.name', { caption: t(sampleNameKey) }), exact: true })
}

export async function openHelpFromTheMenu(page: Page): Promise<void> {
  await openTheMenu(page)
  await menuEntry(page, t('help.title')).tap()
  await expect(helpHeading(page)).toBeFocused()
}

export async function openAboutFromTheMenu(page: Page): Promise<void> {
  await openTheMenu(page)
  await menuEntry(page, t('about.title')).tap()
  await expect(aboutHeading(page)).toBeFocused()
}

export async function openHelpChapter(page: Page, title: string): Promise<void> {
  await helpChapterToggle(page, title).tap()
  await expect(helpChapterToggle(page, title)).toHaveAttribute('aria-expanded', 'true')
  await expect(helpChapterBody(page, title)).toBeVisible()
}

export async function openCredits(page: Page): Promise<void> {
  await creditsToggle(page).tap()
  await expect(creditsToggle(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('heading', { level: 3, name: t('credits.phone.title'), exact: true })).toBeVisible()
}

export async function openLicence(page: Page, licence: Licence): Promise<void> {
  await licenceToggle(page, licence).tap()
  await expect(licenceToggle(page, licence)).toHaveAttribute('aria-expanded', 'true')
  await expect(licenceText(page, licence)).toBeVisible()
}

export async function openTheBelAirBoard(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

export async function openHelpWithChapter(page: Page, title: string): Promise<void> {
  await openTheBelAirBoard(page)
  await openHelpFromTheMenu(page)
  await openHelpChapter(page, title)
}

export async function openAboutWithLicence(page: Page, licence: Licence): Promise<void> {
  await openTheBelAirBoard(page)
  await openAboutFromTheMenu(page)
  await openCredits(page)
  await openLicence(page, licence)
}

const packageSchema = z.object({ version: z.string() })

export async function webPackageVersion(): Promise<string> {
  const text = await readFile(join(import.meta.dirname, '..', 'package.json'), 'utf8')

  return packageSchema.parse(JSON.parse(text)).version
}
