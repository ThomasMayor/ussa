import {
  defaultClientStore,
  favouriteOf,
  readClientStore,
  StartChoiceKind,
  TransportMode,
} from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  acceptTheToken,
  activateWith,
  activationField,
  answerAccessChecks,
  newAccessToken,
  openReplace,
  openTheRefusedBoard,
  openTheRefusedSearch,
  replaceNote,
  storedText,
  storedToken,
} from './activation.ts'
import { rows } from './announcements.ts'
import { accessToken, expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import {
  breakTheCamera,
  CameraAnswer,
  cameraUse,
  expectTheCameraReleased,
  giveTheHeldCamera,
  openTheScan,
  openTheScanWithItsCamera,
  scanCancel,
  scanControl,
  scanView,
  showTheCode,
  standInForTheCamera,
  startScanning,
  withoutCameraInPages,
  withoutCanvasToRead,
} from './camera.ts'
import { showThePage } from './place.ts'
import { apiRequestsOf, type RecordedRequest, recordRequests } from './requests.ts'
import { seedClientStore } from './store.ts'
import { setTextSize } from './text-size.ts'
import { alsoOnWebkit, alsoOnWebkitTurned } from './webkit-tags.ts'

const link = `http://localhost:4317/#token=${newAccessToken}`
const partOfTheScan = /\/src\/activation\/scan\/|\/qr_decode|\/node_modules\/.*\/qr\//
const appFiles = /^GET http:\/\/localhost:4317\/(src|node_modules|@vite|@id|@fs|@vite-plugin[^/]*|fonts|icons)\//
const plainpalais = favouriteOf({
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  modes: [TransportMode.Tram],
})

function requestsBesideTheAppFiles(recorded: readonly RecordedRequest[]): string[] {
  return recorded.map(({ method, url }) => `${method} ${url}`).filter((request) => !appFiles.test(request))
}

async function everythingKept(page: Page) {
  return page.evaluate(async () => ({
    local: Object.keys(window.localStorage),
    session: Object.keys(window.sessionStorage),
    databases: (await indexedDB.databases()).length,
    caches: await caches.keys(),
    cookie: document.cookie,
  }))
}

const ends: readonly { what: string; end: (page: Page) => Promise<unknown> }[] = [
  { what: '« Annuler »', end: (page) => scanCancel(page).tap() },
  {
    what: 'the back control',
    end: (page) =>
      scanView(page)
        .getByRole('button', { name: t('board.back') })
        .tap(),
  },
  { what: "the phone's own back", end: (page) => page.goBack() },
  { what: 'the Escape key', end: (page) => page.keyboard.press('Escape') },
  { what: 'the app in the background', end: (page) => showThePage(page, false) },
  {
    what: 'the page closed',
    end: (page) =>
      page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide'))
      }),
  },
]

test.describe('006 the activation by scanning (US2, FR-007 to FR-012)', () => {
  test.beforeEach(async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
  })

  test('the code activates the app: the camera released, only the requests of an activation, nothing else kept (AS-1, SC-002, SC-003)', async ({
    page,
  }) => {
    await standInForTheCamera(page, CameraAnswer.Granted, link)
    await page.goto('/')
    const before = await everythingKept(page)
    const recorded = recordRequests(page)

    await scanControl(page).tap()

    await expect(rows(page).first()).toBeVisible()
    await expectTheCameraReleased(page)
    await expect(scanView(page)).toHaveCount(0)
    expect(requestsBesideTheAppFiles(recorded)).toEqual(['POST http://localhost:4317/v1/nearby'])
    expect(await storedToken(page)).toBe(newAccessToken)
    expect(await everythingKept(page)).toEqual({ ...before, local: ['nearby-departures'] })
    expect({ ...readClientStore(JSON.parse((await storedText(page)) ?? 'null')), lastBoard: undefined }).toEqual({
      ...defaultClientStore(),
      accessToken: newAccessToken,
      startChoice: { kind: StartChoiceKind.Nearby },
      lastBoard: undefined,
    })
    expect(page.url()).not.toContain(newAccessToken)

    await page.goBack()
    await expect(page.getByRole('heading', { level: 1, name: t('start.title') })).toBeVisible()
  })

  test('a code that is not the activation link is said so while the scan goes on, then the right one is read (AS-3)', async ({
    page,
  }) => {
    await standInForTheCamera(page, CameraAnswer.Granted, 'https://example.ch/menu')
    await page.goto('/')
    await startScanning(page)

    await expect(scanView(page).getByRole('status')).toHaveText(t('scan.notActivation'))
    expect(await storedText(page)).toBeNull()
    expect((await cameraUse(page)).tracks).toEqual(['live'])

    await showTheCode(page, link)
    await expect(rows(page).first()).toBeVisible()
    await expectTheCameraReleased(page)
  })

  for (const { what, end } of ends) {
    test(
      `${what} releases the camera within a second, and the field is still there (AS-2, SC-002)`,
      { tag: [alsoOnWebkit, alsoOnWebkitTurned] },
      async ({ page, browserName }) => {
        await standInForTheCamera(page, CameraAnswer.Granted)
        await page.goto('/')
        await (browserName === 'webkit' ? openTheScanWithItsCamera(page) : startScanning(page))

        await end(page)
        await expectTheCameraReleased(page)
        await expect(page.locator('video')).toHaveCount(0)

        await showThePage(page, true)
        await expect(scanView(page)).toHaveCount(0)
        await expect(scanControl(page)).toBeFocused()
        await expect(activationField(page)).toBeVisible()
        expect(await storedText(page)).toBeNull()
      },
    )

    test(
      `a camera given after ${what} is released at once and never shown (FR-009)`,
      { tag: alsoOnWebkit },
      async ({ page }) => {
        await standInForTheCamera(page, CameraAnswer.Held, link)
        await page.goto('/')
        await openTheScan(page)
        await expect.poll(async () => (await cameraUse(page)).asked).toBe(1)

        await end(page)
        await expect(page.locator('video')).toHaveCount(0)
        await giveTheHeldCamera(page)

        await expectTheCameraReleased(page)
        await expect(page.locator('video')).toHaveCount(0)
        expect(await storedText(page)).toBeNull()
      },
    )
  }

  const refusals = [
    {
      answer: CameraAnswer.Denied,
      title: t('activation.camera.denied.title'),
      text: t('activation.camera.denied.text', { scan: t('activation.scan') }),
      scansAgain: true,
    },
    {
      answer: CameraAnswer.Absent,
      title: t('activation.camera.absent.title'),
      text: t('activation.camera.absent.text'),
      scansAgain: false,
    },
    {
      answer: CameraAnswer.Unavailable,
      title: t('activation.camera.unavailable.title'),
      text: t('activation.camera.unavailable.text'),
      scansAgain: true,
    },
  ]

  for (const { answer, title, text, scansAgain } of refusals) {
    test(
      `a camera that answers ${answer} is said in plain words, and the field activates (AS-4, FR-011)`,
      { tag: alsoOnWebkit },
      async ({ page }) => {
        await standInForTheCamera(page, answer)
        await page.goto('/')
        await scanControl(page).tap()

        const note = page.locator('.activation-note')
        await expect(note).toHaveText(`${title}${text}`)
        await expect(note).toBeFocused()
        await expect(scanView(page)).toHaveCount(0)
        await expect(scanControl(page)).toHaveCount(scansAgain ? 1 : 0)
        const app = t('app.name')
        await expect(page.locator('.state-text')).toHaveText(
          scansAgain ? t('state.notActivated.text', { app }) : t('state.notActivated.textNoCamera', { app }),
        )

        await activateWith(page, link)
        await expect(rows(page).first()).toBeVisible()
      },
    )
  }

  const failures: readonly {
    what: string
    prepare: (page: Page) => Promise<void>
    fail: (page: Page) => Promise<void>
  }[] = [
    { what: 'that stops by itself', prepare: () => Promise.resolve(), fail: breakTheCamera },
    { what: 'whose image cannot be read', prepare: withoutCanvasToRead, fail: () => Promise.resolve() },
  ]

  for (const { what, prepare, fail } of failures) {
    test(`a camera ${what} is released and said unavailable (AS-2, FR-009)`, async ({ page }) => {
      await standInForTheCamera(page, CameraAnswer.Granted)
      await prepare(page)
      await page.goto('/')
      await openTheScan(page)
      await expect.poll(async () => (await cameraUse(page)).tracks.length).toBe(1)

      await fail(page)

      await expect(page.locator('.activation-note')).toContainText(t('activation.camera.unavailable.title'))
      await expectTheCameraReleased(page)
      await expect(scanView(page)).toHaveCount(0)
    })
  }

  test(
    'an ordinary open loads nothing of the scan and asks for no camera (AS-5, SC-004)',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await standInForTheCamera(page, CameraAnswer.Granted)
      const recorded = recordRequests(page)
      await openActivated(page)
      await expect(rows(page).first()).toBeVisible()

      expect(recorded.filter(({ url }) => partOfTheScan.test(url))).toEqual([])
      expect((await cameraUse(page)).asked).toBe(0)
    },
  )

  test('« Activation requise » loads nothing of the scan either, until the tap', async ({ page }) => {
    await standInForTheCamera(page, CameraAnswer.Granted)
    const recorded = recordRequests(page)
    await page.goto('/')
    await expect(scanControl(page)).toBeVisible()
    expect(recorded.filter(({ url }) => partOfTheScan.test(url))).toEqual([])

    await startScanning(page)
    expect(recorded.filter(({ url }) => partOfTheScan.test(url)).length).toBeGreaterThan(0)
    expect(
      await scanView(page)
        .locator('video')
        .evaluate((video) =>
          video instanceof HTMLVideoElement
            ? { playsInline: video.playsInline, muted: video.muted, autoplay: video.autoplay, paused: video.paused }
            : undefined,
        ),
    ).toEqual({ playsInline: true, muted: true, autoplay: true, paused: false })
    expect(apiRequestsOf(recorded)).toEqual([])
  })

  test(
    'a browser that cannot use a camera in a page offers the field only (AS-6)',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await withoutCameraInPages(page)
      await page.goto('/')

      await expect(activationField(page)).toBeVisible()
      await expect(page.getByText(t('state.notActivated.textNoCamera', { app: t('app.name') }))).toBeVisible()
      await expect(scanControl(page)).toHaveCount(0)
    },
  )

  test(
    'when the part cannot be loaded, the screen says so and a tap tries again',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await standInForTheCamera(page, CameraAnswer.Granted)
      await page.goto('/')
      await page.route('**/src/activation/scan/scan-view.tsx*', (route) => route.abort('failed'))
      await scanControl(page).tap()
      await expect(page.locator('.activation-note')).toContainText(t('activation.scan.notLoaded.title'))

      await page.unroute('**/src/activation/scan/scan-view.tsx*')
      await openTheScanWithItsCamera(page)
      await expect(page.locator('.activation-note')).toHaveCount(0)
    },
  )

  test('the screen under the view is out of reach, and the keyboard goes through the view only', async ({ page }) => {
    await standInForTheCamera(page, CameraAnswer.Granted)
    await page.goto('/')
    await startScanning(page)
    await expect(page.locator('main')).toHaveAttribute('inert', '')
    await expect(page.getByRole('heading', { name: t('scan.title') })).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(scanCancel(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(scanControl(page)).toBeFocused()
    await expect(page.locator('main')).not.toHaveAttribute('inert', '')
  })
})

test.describe('006 the scan on the other screens that activate (FR-006a, FR-007)', () => {
  test('« Remplacer mon activation » by scan sends one check, and only the token changes (SC-003)', async ({
    page,
  }) => {
    await seedClientStore(page, { ...defaultClientStore(), favourites: [plainpalais], mapShown: false })
    await standInForTheCamera(page, CameraAnswer.Granted, link)
    const checks = await answerAccessChecks(page, acceptTheToken)
    await openReplace(page)
    const before = readClientStore(JSON.parse((await storedText(page)) ?? 'null'))
    const keptBefore = await everythingKept(page)
    const recorded = recordRequests(page)

    await scanControl(page).tap()

    await expect(replaceNote(page)).toHaveText(t('replace.done'))
    await expect(replaceNote(page)).toBeFocused()
    await expectTheCameraReleased(page)
    expect(checks.tokens).toEqual([`Bearer ${newAccessToken}`])
    expect(requestsBesideTheAppFiles(recorded)).toEqual(['GET http://localhost:4317/v1/access'])
    expect(before.accessToken).toBe(accessToken)
    expect(readClientStore(JSON.parse((await storedText(page)) ?? 'null'))).toEqual({
      ...before,
      accessToken: newAccessToken,
    })
    expect(await everythingKept(page)).toEqual(keptBefore)
  })

  test('the app refused by the server comes back by a scan', async ({ page }) => {
    await standInForTheCamera(page, CameraAnswer.Granted, link)
    await openTheRefusedBoard(page)

    await scanControl(page).tap()

    await expect(rows(page).first()).toBeVisible()
    await expectTheCameraReleased(page)
    expect(await storedToken(page)).toBe(newAccessToken)
  })

  test('a refused search is made again after a scan', async ({ page }) => {
    await standInForTheCamera(page, CameraAnswer.Granted, link)
    await openTheRefusedSearch(page)
    await page.unroute('**/v1/stops/search')
    await page.route('**/v1/stops/search', (route) => route.fulfill({ json: { stops: [] } }))

    await scanControl(page).tap()

    await expect(page.locator('.state-title')).toHaveText(t('search.noResult.title'))
    await expectTheCameraReleased(page)
    await expect(page.getByRole('searchbox', { name: t('search.placeholder') })).toHaveValue('plainp')
    expect(await storedToken(page)).toBe(newAccessToken)
  })

  test('a scan cancelled in a refused search leaves the search as it was', async ({ page }) => {
    await standInForTheCamera(page, CameraAnswer.Granted)
    await openTheRefusedSearch(page)
    await startScanning(page)

    await page.goBack()

    await expectTheCameraReleased(page)
    await expect(page.getByRole('searchbox', { name: t('search.placeholder') })).toHaveValue('plainp')
    await expect(scanControl(page)).toBeFocused()
  })
})

test.describe('006 the room of the scan (evaluation rules 28 and 29)', () => {
  const portrait = { width: 412, height: 839 }
  const landscape = { width: 839, height: 412 }

  for (const percent of [100, 200]) {
    for (const [name, viewport] of [
      ['portrait', portrait],
      ['landscape', landscape],
    ] as const) {
      test(`in ${name} at ${String(percent)} % text, the image keeps 160 px at least, the guide fits and « Annuler » is in view`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport)
        await standInForTheCamera(page, CameraAnswer.Granted, 'bonjour')
        await page.goto('/')
        await setTextSize(page, percent)
        await startScanning(page)
        await expect(scanView(page).getByRole('status')).toHaveText(t('scan.notActivation'))

        const image = await scanView(page).locator('.scan-image').boundingBox()
        const guide = await scanView(page).locator('.scan-guide').boundingBox()
        const words = await scanView(page).locator('.scan-words').boundingBox()
        if (image === null || guide === null || words === null) {
          throw new Error('The view is not laid out')
        }

        expect(Math.min(image.width, image.height)).toBeGreaterThanOrEqual(160)
        expect(guide.width).toBeCloseTo(guide.height, 0)
        expect(guide.width).toBeLessThanOrEqual(image.width * 0.62 + 1)
        expect(guide.height).toBeLessThanOrEqual(image.height * 0.8 + 1)
        expect(words.x >= image.x + image.width - 1).toBe(name === 'landscape')
        await expect(scanCancel(page)).toBeInViewport({ ratio: 1 })
        await scanView(page).getByText(t('activation.scan.privacy')).scrollIntoViewIfNeeded()
        await expect(scanView(page).getByText(t('activation.scan.privacy'))).toBeInViewport({ ratio: 0.95 })
        await expect(scanCancel(page)).toBeInViewport({ ratio: 1 })
      })
    }
  }

  test('a rotation keeps the scan going with the same camera', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await standInForTheCamera(page, CameraAnswer.Granted)
    await page.goto('/')
    await startScanning(page)

    await page.setViewportSize(landscape)
    await page.setViewportSize(portrait)
    await page.setViewportSize(landscape)
    expect(await cameraUse(page)).toEqual({ asked: 1, tracks: ['live'] })

    await showTheCode(page, link)
    await expect(rows(page).first()).toBeVisible()
    await expectTheCameraReleased(page)
  })
})
