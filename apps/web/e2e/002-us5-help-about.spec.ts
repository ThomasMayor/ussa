import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { mapMarkerAttribute } from '../src/map/marker-kinds.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  NearbyFixture,
  networkFailureAnswer,
  openActivated,
  serveNearbyBoard,
  test,
} from './api-fixtures.ts'
import { rows, stateTitle } from './announcements.ts'
import { failureBanner, menuControl } from './header.ts'
import {
  aboutHeading,
  AuthorLink,
  authorLink,
  authorLinks,
  authorLinkUrl,
  helpChapterBody,
  helpChapterHeadings,
  helpChapterTerm,
  helpChapterTitles,
  helpChapterToggle,
  helpChapterToggles,
  helpExample,
  helpExampleNamesByChapter,
  helpExamples,
  licences,
  licenceText,
  licenceToggle,
  mapChapterTitle,
  openAboutFromTheMenu,
  openCredits,
  openHelpChapter,
  openHelpFromTheMenu,
  openLicence,
  openTheBelAirBoard,
  freshnessChapterTitle,
  rowChapterTitle,
  stateCardsChapterTitle,
  webPackageVersion,
} from './help-about.ts'
import { mapRequestPattern, markers } from './map.ts'
import { type RecordedRequest, recordRequests } from './requests.ts'

const quietMilliseconds = 500

function requestsLeavingTheApp(page: Page, recorded: readonly RecordedRequest[]): string[] {
  const appOrigin = new URL(page.url()).origin

  return recorded.filter((request) => new URL(request.url).origin !== appOrigin).map((request) => request.url)
}

async function expectEveryChapterToOpenOneAtATime(page: Page): Promise<void> {
  await expect(helpChapterHeadings(page)).toHaveText(helpChapterTitles)
  for (const toggle of await helpChapterToggles(page).all()) {
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  }

  for (const title of helpChapterTitles) {
    await openHelpChapter(page, title)

    await expect(helpChapterToggle(page, title)).toBeFocused()
    await expect(helpChapterBody(page, title).locator('.help-lead')).not.toBeEmpty()
    await expect(helpChapterToggles(page).and(page.locator('[aria-expanded="true"]'))).toHaveCount(1)
  }

  const lastTitle = helpChapterTitles.at(-1) ?? ''
  await helpChapterToggle(page, lastTitle).tap()
  await expect(helpChapterToggle(page, lastTitle)).toHaveAttribute('aria-expanded', 'false')
  await expect(helpChapterBody(page, lastTitle)).toBeHidden()
  await expect(helpChapterToggles(page).and(page.locator('[aria-expanded="true"]'))).toHaveCount(0)
}

async function cutTheNetwork(page: Page): Promise<void> {
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/**', networkFailureAnswer)
  await page.context().setOffline(true)
}

test.describe('002 US5 Aide, online and offline (AS-5.3, FR-019, design decision 13)', () => {
  test('AS-5.3 online: Aide shows its intro and every chapter heading in order, all closed; each chapter opens on a tap with its lead, one at a time, the focus staying on its control, and a second tap closes it, with no request', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    const recorded = recordRequests(page)

    await openHelpFromTheMenu(page)

    await expect(page.locator('main.help-screen .help-intro')).toHaveText(t('help.intro'))
    await expectEveryChapterToOpenOneAtATime(page)
    await page.waitForTimeout(quietMilliseconds)
    expect(recorded.map((request) => request.url)).toEqual([])
  })

  test('AS-5.3 offline after the page loaded (the network cut and the server unreachable over a kept board): every chapter heading is there and each chapter opens, and the state cards chapter explains the offline card', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await cutTheNetwork(page)
    const recorded = recordRequests(page)

    await openHelpFromTheMenu(page)

    await expectEveryChapterToOpenOneAtATime(page)
    await openHelpChapter(page, stateCardsChapterTitle)
    await expect(helpChapterTerm(page, stateCardsChapterTitle, t('state.offline.title'))).toHaveCount(1)
    expect(requestsLeavingTheApp(page, recorded)).toEqual([])
  })

  test('AS-5.3 offline from the "server unreachable" card, the page loaded and then the network cut: Aide opens from its menu, every chapter opens, and the state cards chapter explains that card', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await failNearbyRequestsWithNetworkError(page)
    await openActivated(page)
    const cardTitle = stateTitle(page, 1, t('state.serverUnreachable.title'))
    await expect(cardTitle).toBeVisible()
    await cutTheNetwork(page)

    await openHelpFromTheMenu(page)

    await expectEveryChapterToOpenOneAtATime(page)
    await openHelpChapter(page, stateCardsChapterTitle)
    await expect(helpChapterTerm(page, stateCardsChapterTitle, t('state.serverUnreachable.title'))).toHaveCount(1)

    await page.goBack()
    await expect(cardTitle).toBeVisible()
    await expect(menuControl(page)).toBeFocused()
  })

  test('FR-019 the samples of « Lire une rangée » and of the freshness sit in figures named « Exemple : … » with a visible « Exemple » tag, and hold no live region', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await openHelpFromTheMenu(page)

    await openHelpChapter(page, rowChapterTitle)
    const times = helpExample(page, 'help.sample.times.name')
    await expect(times).toBeVisible()
    await expect(times.locator('.help-example-tag')).toHaveText(t('help.example'))
    await expect(times.locator('.help-example-tag')).toBeVisible()
    await expect(times.getByRole('listitem')).toHaveCount(7)

    await openHelpChapter(page, freshnessChapterTitle)
    await expect(times).toHaveCount(0)
    const ages = helpExample(page, 'help.sample.ages.name')
    await expect(ages).toBeVisible()
    await expect(ages.locator('.help-example-tag')).toHaveText(t('help.example'))
    await expect(ages.getByRole('listitem')).toHaveCount(3)
    await expect(page.locator('main.help-screen [aria-live], main.help-screen [role="status"]')).toHaveCount(0)
  })
})

test.describe('002 Aide live examples (owner choice of 2026-11-29, T132–T133)', () => {
  test('opening a chapter under a long open one closes that one and shows the opened chapter from its top, its first example in view (hand test of 2026-11-30)', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await openHelpFromTheMenu(page)
    await openHelpChapter(page, t('help.nearby.title'))
    await helpChapterToggle(page, rowChapterTitle).scrollIntoViewIfNeeded()

    await openHelpChapter(page, rowChapterTitle)

    await expect(helpChapterToggle(page, t('help.nearby.title'))).toHaveAttribute('aria-expanded', 'false')
    const body = await page.locator('main.help-screen .help-body').boundingBox()
    const chapter = await helpChapterToggle(page, rowChapterTitle).boundingBox()
    expect(Math.abs((chapter?.y ?? -100) - (body?.y ?? 100))).toBeLessThanOrEqual(1)
    await expect(helpChapterBody(page, rowChapterTitle).locator('figure.help-example').first()).toBeInViewport()
    await expect(helpChapterToggle(page, rowChapterTitle)).toBeFocused()
  })

  test('each chapter shows its examples, built from the app and marked « Exemple »: the app part inert and hidden, its parts captioned, and the keyboard never stops inside one', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await openHelpFromTheMenu(page)

    for (const [title, names] of helpExampleNamesByChapter()) {
      await openHelpChapter(page, title)
      const examples = helpExamples(page)
      await expect(examples).toHaveCount(names.length)
      expect(
        await examples.evaluateAll((figures) => figures.map((figure) => figure.getAttribute('aria-label'))),
      ).toEqual(names)

      for (const view of await page.locator('main.help-screen .help-example-view').all()) {
        await expect(view).toBeVisible()
        await expect(view).toHaveAttribute('inert', '')
        await expect(view).toHaveAttribute('aria-hidden', 'true')
        await expect(view.locator('xpath=following-sibling::ul[1]').locator('li').first()).toBeVisible()
      }

      await helpChapterToggle(page, title).focus()
      for (let step = 0; step < 12; step += 1) {
        await page.keyboard.press('Tab')
        expect(
          await page.evaluate(() => document.activeElement?.closest('.help-example-view') !== null),
          `${title}, Tab ${String(step + 1)}`,
        ).toBe(false)
      }
    }
  })
})

test.describe('003 Aide: the map, the places and the line screen (FR-023, research R19, evaluation rule 47)', () => {
  test('« La carte » shows a legend of eight signs drawn by the shapes of the map, each inside its box and captioned, without the map being loaded or asked for', async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    const recorded = recordRequests(page)
    await openHelpFromTheMenu(page)

    await openHelpChapter(page, mapChapterTitle)

    const legend = helpExample(page, 'help.sample.legend.name')
    await expect(legend.getByRole('listitem')).toHaveCount(8)
    expect(
      await markers(page).evaluateAll(
        (shapes, attribute) => shapes.map((shape) => shape.getAttribute(attribute)),
        mapMarkerAttribute,
      ),
    ).toEqual(['platform', 'stop', 'stacked-stop', 'rider', 'rider', 'rider', 'place', 'candidate'])
    for (const item of await legend.getByRole('listitem').all()) {
      const box = item.locator('.help-sample-marker')
      await expect(box).toBeVisible()
      await expect(box).toHaveAttribute('aria-hidden', 'true')
      await expect(item.locator('.help-sample-caption')).not.toBeEmpty()
      expect(
        await box.evaluate((element) => {
          const frame = element.getBoundingClientRect()

          const shapes = [
            ...element.querySelectorAll(
              '.map-square, .map-rider-dot, .map-rider-heading path, .map-rider-accuracy, .map-place, .map-candidate',
            ),
          ].map((shape) => shape.getBoundingClientRect())

          return (
            shapes.length > 0 &&
            shapes.every(
              (shape) =>
                shape.width > 0 &&
                shape.left >= frame.left &&
                shape.right <= frame.right &&
                shape.top >= frame.top &&
                shape.bottom <= frame.bottom,
            )
          )
        }),
      ).toBe(true)
    }

    await page.waitForTimeout(quietMilliseconds)
    expect(recorded.map((request) => request.url).filter((url) => mapRequestPattern.test(url))).toEqual([])
  })
})

interface AppPageState {
  url: string
  historyState: string
  historyLength: number
  heading: string
}

async function appPageStateOf(page: Page): Promise<AppPageState> {
  return page.evaluate(() => ({
    url: window.location.href,
    historyState: JSON.stringify(window.history.state),
    historyLength: window.history.length,
    heading: document.querySelector('h1')?.textContent ?? '',
  }))
}

interface LinkRequest {
  url: string
  referer: string | undefined
}

async function stubTheLink(page: Page, link: AuthorLink): Promise<LinkRequest[]> {
  const address = authorLinkUrl(link)
  const requests: LinkRequest[] = []
  await page.context().route(
    (url) => url.href === address,
    async (route) => {
      requests.push({ url: route.request().url(), referer: route.request().headers().referer })
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>stub</title>' })
    },
  )

  return requests
}

test.describe('002 US5 À propos (AS-5.4, FR-020, FR-020a, constitution III)', () => {
  test("AS-5.4 À propos shows the app's name, the version of apps/web/package.json, the attribution and the author's links; no request leaves the app origin while it is shown, its licences opened and its end scrolled into view", async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    const recorded = recordRequests(page)

    await openAboutFromTheMenu(page)

    const about = page.locator('main.about-screen')
    await expect(about.locator('.about-name')).toHaveText(t('app.name'))
    await expect(
      about.getByText(t('about.version', { version: await webPackageVersion() }), { exact: true }),
    ).toBeVisible()
    await expect(about.getByText(t('about.data', { attribution: t('attribution') }), { exact: true })).toBeVisible()
    expect(t('attribution')).toContain('opentransportdata.swiss')
    for (const link of authorLinks) {
      await expect(authorLink(page, link)).toBeVisible()
      await expect(authorLink(page, link)).toHaveAttribute('href', authorLinkUrl(link))
      await expect(authorLink(page, link)).toHaveAttribute('target', '_blank')
      await expect(authorLink(page, link)).toHaveAttribute('rel', 'noopener noreferrer')
    }

    await openCredits(page)
    for (const licence of licences) {
      await openLicence(page, licence)
      await expect(licenceToggle(page, licence)).toBeFocused()
      await licenceText(page, licence).scrollIntoViewIfNeeded()
      await licenceToggle(page, licence).tap()
      await expect(licenceText(page, licence)).toHaveCount(0)
    }

    await page.waitForTimeout(quietMilliseconds)
    expect(requestsLeavingTheApp(page, recorded)).toEqual([])
    expect(recorded.filter((request) => new URL(request.url).pathname.startsWith('/v1/'))).toEqual([])
  })

  for (const link of authorLinks) {
    test(`AS-5.4 a tap on ${link} opens a popup on ${authorLinkUrl(link)}, with no opener and no referrer, and the app page stays as it was`, async ({
      page,
    }) => {
      const linkRequests = await stubTheLink(page, link)
      await openTheBelAirBoard(page)
      await openAboutFromTheMenu(page)
      await authorLink(page, link).scrollIntoViewIfNeeded()
      const before = await appPageStateOf(page)

      const [popup] = await Promise.all([page.waitForEvent('popup'), authorLink(page, link).tap()])
      await popup.waitForLoadState()

      expect(popup.url()).toBe(authorLinkUrl(link))
      expect(await popup.evaluate(() => window.opener === null)).toBe(true)
      expect(linkRequests).toEqual([{ url: authorLinkUrl(link), referer: undefined }])
      await expect(aboutHeading(page)).toBeVisible()
      expect(await appPageStateOf(page)).toEqual(before)
      await popup.close()
      await expect(aboutHeading(page)).toBeVisible()
    })

    test(`AS-5.4 a tap on ${link} with the API offline and the network cut opens its popup and leaves the app as it was`, async ({
      page,
    }) => {
      await stubTheLink(page, link)
      await openTheBelAirBoard(page)
      await openAboutFromTheMenu(page)
      await cutTheNetwork(page)
      await authorLink(page, link).scrollIntoViewIfNeeded()
      const before = await appPageStateOf(page)

      const [popup] = await Promise.all([page.waitForEvent('popup'), authorLink(page, link).tap()])

      await expect(aboutHeading(page)).toBeVisible()
      expect(await appPageStateOf(page)).toEqual(before)
      await expect(failureBanner(page)).toHaveCount(0)
      await expect(page.locator('.state-title')).toHaveCount(0)
      await popup.close()
      await page.goBack()
      await expect(rows(page).first()).toBeVisible()
      await expect(menuControl(page)).toBeFocused()
    })
  }

  test("003 FR-023 À propos credits the map: OpenStreetMap's contributors under the ODbL without opening anything, and says that saved places stay on the phone", async ({
    page,
  }) => {
    await openTheBelAirBoard(page)
    await openAboutFromTheMenu(page)
    const about = page.locator('main.about-screen')

    await expect(about.getByText(t('about.privacy'), { exact: true })).toBeVisible()
    expect(t('about.privacy')).toContain('Vos favoris, lieux enregistrés et réglages restent sur ce téléphone.')
    const mapCredit = about.getByText(t('about.credits.map', { attribution: t('map.attribution') }), { exact: true })
    await mapCredit.scrollIntoViewIfNeeded()
    await expect(mapCredit).toBeVisible()
    await expect(about.getByRole('link')).toHaveCount(2)
  })
})
