import type { Locator, Page, Request, Route } from '@playwright/test'
import { z } from 'zod'
import { pillQuietMilliseconds } from '../src/map/choose-point.ts'
import { ComponentMark, componentMarkSelector, FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard } from './api-fixtures.ts'
import { dragTheMap, expectTheMapDrawn } from './map.ts'
import { serveMap } from './map-fixtures.ts'
import { storeOf } from './start.ts'
import { seedClientStore } from './store.ts'

export const riderPosition = { latitude: 46.2047, longitude: 6.143 }

const nearbyBodySchema = z.record(z.string(), z.unknown())
const pointSchema = z.object({ latitude: z.number(), longitude: z.number() })
const callsSchema = z.object({ current: z.number(), watch: z.number(), cleared: z.number() })

export type GeolocationCalls = z.infer<typeof callsSchema>

export function placeBand(page: Page): Locator {
  return page.locator(componentMarkSelector(ComponentMark.PlaceBand))
}

export function placeName(page: Page): Locator {
  return page.locator(focusMarkSelector(FocusMark.PlaceName))
}

export function backToMyPosition(page: Page): Locator {
  return placeBand(page).getByRole('button', { name: 'Ma position', exact: true })
}

export function pill(page: Page): Locator {
  return page.locator('.map-pill:not(.map-pill-away)')
}

export function reticle(page: Page): Locator {
  return page.locator('.map-aim-mark:not(.map-aim-mark-away) [data-map-marker="candidate"]')
}

export async function aimAway(page: Page, dx = 90, dy = 50): Promise<void> {
  await expectTheMapDrawn(page)
  await dragTheMap(page, dx, dy)
  await page.clock.fastForward(1000)
  await expect(pill(page)).toBeVisible()
}

export async function chooseTheAimedPoint(page: Page): Promise<void> {
  await expect(async () => {
    await page.clock.fastForward(pillQuietMilliseconds)
    await pill(page).tap({ timeout: 2000 })
    await expect(placeBand(page)).toBeVisible({ timeout: 2000 })
  }).toPass()
}

export async function chooseAPlace(page: Page): Promise<void> {
  await aimAway(page)
  await chooseTheAimedPoint(page)
}

export function nearbyBodies(page: Page): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = []
  page.on('request', (request: Request) => {
    if (request.url().endsWith('/v1/nearby')) {
      bodies.push(nearbyBodySchema.parse(request.postDataJSON()))
    }
  })

  return bodies
}

export function pointOf(body: Record<string, unknown> | undefined): { latitude: number; longitude: number } {
  return pointSchema.parse(body)
}

export function isAroundTheRider(body: Record<string, unknown> | undefined): boolean {
  const { latitude, longitude } = pointOf(body)

  return latitude === riderPosition.latitude && longitude === riderPosition.longitude
}

export async function countGeolocationCalls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls = { current: 0, watch: 0, cleared: 0 }
    const geolocation = navigator.geolocation
    const locate = geolocation.getCurrentPosition.bind(geolocation)
    const watch = geolocation.watchPosition.bind(geolocation)
    const clear = geolocation.clearWatch.bind(geolocation)
    Reflect.set(window, 'geolocationCalls', calls)

    geolocation.getCurrentPosition = (success, error, options) => {
      calls.current += 1
      locate(success, error, options)
    }

    geolocation.watchPosition = (success, error, options) => {
      calls.watch += 1

      return watch(success, error, options)
    }

    geolocation.clearWatch = (id) => {
      calls.cleared += 1
      clear(id)
    }
  })
}

export async function geolocationCalls(page: Page): Promise<GeolocationCalls> {
  return callsSchema.parse(await page.evaluate((): unknown => Reflect.get(window, 'geolocationCalls')))
}

export async function showThePage(page: Page, visible: boolean): Promise<void> {
  await page.evaluate(
    (state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    },
    visible ? 'visible' : 'hidden',
  )
}

export async function answerAroundAPlace(page: Page, answer: (route: Route) => Promise<void>): Promise<void> {
  await page.route('**/v1/nearby', async (route) => {
    const { latitude } = pointSchema.parse(route.request().postDataJSON())

    if (latitude === riderPosition.latitude) {
      await route.fallback()
    } else {
      await answer(route)
    }
  })
}

export async function openTheLocationDeniedCard(page: Page): Promise<void> {
  await page.context().clearPermissions()
  await page.context().grantPermissions([])
  await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
  await serveMap(page)
  await seedClientStore(page, storeOf([]))
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      configurable: true,
      value: (_done: PositionCallback, failed?: PositionErrorCallback) => {
        failed?.({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
      },
    })
    Object.defineProperty(navigator.geolocation, 'watchPosition', { configurable: true, value: () => 1 })
  })
  await openActivated(page)
  await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
}
