import { readFile } from 'node:fs/promises'
import { boardSchema, type Departure, departureIdentityOf, effectiveAtMilliseconds } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { z } from 'zod'
import { type HeldRequests, waitForFrames } from './announcements.ts'
import { expect, fixturePath, type NearbyFixture, type RouteAnswer, type StopBoardFixture } from './api-fixtures.ts'
import { departureCells, rowTo } from './row-layout.ts'

export enum Motion {
  Leave = 'leave',
  Arrive = 'arrive',
  Sweep = 'sweep',
  SwipeBack = 'swipe-back',
  SlideOut = 'slide-out',
}

export interface LeavingDeparture {
  fixture: NearbyFixture | StopBoardFixture
  lineCode: string
  destination: string
  tripId: string
  stopId: string
  timetabledAt: string
}

const createdAnimationsSchema = z.array(
  z.object({
    id: z.string(),
    departure: z.string().nullable(),
    classes: z.array(z.string()),
    row: z.string(),
  }),
)

export type CreatedAnimation = z.infer<typeof createdAnimationsSchema>[number]

const motionSchema = z.enum(Motion)
const clockStepMilliseconds = 3000
const clockStepsAtMost = 60

export async function recordCreatedAnimations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const created: { animation: Animation; departure: string | null; classes: string[]; row: string }[] = []

    function rowOf(target: Element): string {
      const row = target.closest('li.way-out')
      if (row === null) {
        return ''
      }

      const lineCode = row.querySelector('.line-code')?.textContent ?? ''
      const destination = row.querySelector('.way-out-destination')?.textContent ?? ''

      return `${lineCode} ${destination}`
    }

    function animateAndRecord(
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      options?: number | KeyframeAnimationOptions,
    ): Animation {
      const animation = Element.prototype.animate.call(this, keyframes, options)
      const token = this.closest('.departure-token, .departed-mark') ?? this
      created.push({
        animation,
        departure: this.closest('[data-departure]')?.getAttribute('data-departure') ?? null,
        classes: [...token.classList],
        row: rowOf(this),
      })

      return animation
    }

    HTMLElement.prototype.animate = animateAndRecord
    SVGElement.prototype.animate = animateAndRecord

    Object.defineProperty(window, 'createdAnimations', {
      get: () =>
        created.map(({ animation, departure, classes, row }) => ({ id: animation.id, departure, classes, row })),
    })
  })
}

export async function createdAnimations(page: Page, motion: Motion): Promise<CreatedAnimation[]> {
  const created = createdAnimationsSchema.parse(
    await page.evaluate((): unknown => Reflect.get(window, 'createdAnimations')),
  )

  return created.filter(({ id }) => motionSchema.safeParse(id).data === motion)
}

export async function createdCount(page: Page, motion: Motion): Promise<number> {
  return (await createdAnimations(page, motion)).length
}

export async function leavesOf(page: Page, identity: string): Promise<CreatedAnimation[]> {
  return (await createdAnimations(page, Motion.Leave)).filter(({ departure }) => departure === identity)
}

export async function arrivesInRow(page: Page, leaving: LeavingDeparture): Promise<CreatedAnimation[]> {
  const row = `${leaving.lineCode} ${leaving.destination}`

  return (await createdAnimations(page, Motion.Arrive)).filter((created) => created.row === row)
}

export async function arrivesOf(page: Page, identity: string | null): Promise<CreatedAnimation[]> {
  return (await createdAnimations(page, Motion.Arrive)).filter(({ departure }) => departure === identity)
}

export async function sweeps(page: Page): Promise<CreatedAnimation[]> {
  return createdAnimations(page, Motion.Sweep)
}

export function identityOf(leaving: LeavingDeparture): string {
  return departureIdentityOf(leaving)
}

async function departureOf(leaving: LeavingDeparture): Promise<Departure> {
  const board = boardSchema.parse(JSON.parse(await readFile(fixturePath(leaving.fixture), 'utf8')))
  const departure = board.departures.find(
    ({ tripId, stopId, timetabledAt }) =>
      tripId === leaving.tripId && stopId === leaving.stopId && timetabledAt === leaving.timetabledAt,
  )
  if (departure === undefined) {
    throw new Error(`${leaving.fixture} has no departure ${identityOf(leaving)}`)
  }

  return departure
}

export async function shownTimeOf(leaving: LeavingDeparture): Promise<string> {
  return new Date(effectiveAtMilliseconds(await departureOf(leaving))).toISOString()
}

export function leavingRow(page: Page, leaving: LeavingDeparture): Locator {
  return rowTo(page, leaving.lineCode, leaving.destination)
}

function shownTime(page: Page, leaving: LeavingDeparture, shownAt: string): Locator {
  return departureCells(leavingRow(page, leaving)).locator(`time[datetime="${shownAt}"]`)
}

export async function expectTheEarliestShown(page: Page, leaving: LeavingDeparture): Promise<void> {
  const row = leavingRow(page, leaving)
  await expect(row).toHaveCount(1)
  await expect(departureCells(row).first().locator('time')).toHaveAttribute('datetime', await shownTimeOf(leaving))
}

export async function runClockUntilDeparted(page: Page, leaving: LeavingDeparture): Promise<void> {
  const shownAt = await shownTimeOf(leaving)
  for (let step = 0; step < clockStepsAtMost; step += 1) {
    if ((await shownTime(page, leaving, shownAt).count()) === 0) {
      await waitForFrames(page)
      await expect(
        leavingRow(page, leaving).locator(':scope > .way-out-row > .way-out-times .departed-mark'),
      ).toHaveCount(1)
      return
    }

    await page.clock.runFor(clockStepMilliseconds)
    await waitForFrames(page)
  }

  throw new Error(`${identityOf(leaving)} never departed`)
}

export async function fastForwardTo(page: Page, at: number): Promise<void> {
  const now = await page.evaluate(() => Date.now())
  if (at <= now) {
    throw new Error(`The page clock is already ${String(now - at)} ms past the jump`)
  }

  await page.clock.fastForward(at - now)
  await waitForFrames(page)
}

export async function fixtureTimePlus(fixture: NearbyFixture | StopBoardFixture, seconds: number): Promise<number> {
  return (
    Date.parse(boardSchema.parse(JSON.parse(await readFile(fixturePath(fixture), 'utf8'))).generatedAt) + seconds * 1000
  )
}

export async function serveFreshStopBoard(page: Page, board: StopBoardFixture): Promise<void> {
  const file = z.looseObject({}).parse(JSON.parse(await readFile(fixturePath(board), 'utf8')))
  await page.unroute('**/v1/stops/*/departures*')
  await page.route('**/v1/stops/*/departures*', async (route) => {
    const generatedAt = new Date(await page.evaluate(() => Date.now())).toISOString()
    await route.fulfill({ json: { ...file, generatedAt } })
  })
}

export interface HeldStopBoards extends HeldRequests {
  hold: () => Promise<void>
}

export function heldStopBoards(page: Page): HeldStopBoards {
  const { promise, resolve } = Promise.withResolvers<RouteAnswer>()

  return {
    hold: async () => {
      await page.unroute('**/v1/stops/*/departures*')
      await page.route('**/v1/stops/*/departures*', async (route) => {
        const answer = await promise
        await answer(route)
      })
    },
    release: resolve,
  }
}

export async function runningAnimationCount(page: Page): Promise<number> {
  return page.evaluate(() => document.getAnimations().length)
}

export async function placeholderShimmers(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.getAnimations().filter((animation) => {
        const effect = animation.effect
        if (!(animation instanceof CSSAnimation) || !(effect instanceof KeyframeEffect) || effect.target === null) {
          return false
        }

        return (
          effect.target.closest('.loading-placeholders') !== null &&
          effect.getComputedTiming().iterations === Number.POSITIVE_INFINITY
        )
      }).length,
  )
}

export async function outlineTransitions(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    function transitionsOf(element: Element, pseudo: string | null): string[] {
      const style = getComputedStyle(element, pseudo)
      const properties = style.transitionProperty.split(',').map((property) => property.trim())
      const durations = style.transitionDuration.split(',').map((duration) => Number.parseFloat(duration))
      const name = `${element.tagName.toLowerCase()}${[...element.classList].map((name) => `.${name}`).join('')}${pseudo ?? ''}`

      return properties.flatMap((property, index) => {
        const duration = durations[index % durations.length] ?? 0
        const animatesOutline = property === 'all' || property.startsWith('outline')

        return animatesOutline && duration > 0 ? [`${name}: ${property} ${String(duration)}s`] : []
      })
    }

    return [...document.querySelectorAll('*')].flatMap((element) =>
      [null, '::before', '::after'].flatMap((pseudo) => transitionsOf(element, pseudo)),
    )
  })
}
