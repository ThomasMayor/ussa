import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ApiErrorCode,
  distanceMeters,
  hiddenModesSchema,
  type KnownTransportMode,
  type NearbyBoard,
  nearbyBoardSchema,
  type StopSearchRequest,
  stopSearchRequestSchema,
  withoutHiddenModes,
} from '@nearby-departures/core'
import { test as base, type Page, type Request, type Route } from '@playwright/test'
import { z } from 'zod'

export enum NearbyFixture {
  BelAir = 'nearby.bel-air',
  CornavinBelAir = 'nearby.cornavin-bel-air',
  CornavinStations = 'nearby.cornavin-stations',
  CornavinBoth = 'nearby.cornavin-both',
  AnnemasseDeffaugt = 'nearby.annemasse-deffaugt',
  NoStopNearby = 'nearby.no-stop-nearby',
}

export const accessToken = 'e2e-access-token-0123456789abcdefghij'

const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const generatedAtSchema = z.object({ generatedAt: z.iso.datetime() })
const nearbyRequestSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  radiusMeters: z.number(),
  hiddenModes: z.array(z.string()),
})

export interface NearbyRoute {
  fixture: NearbyFixture
  latitude?: number
  radiusMeters?: number
}

export interface NearbyRequest {
  latitude: number
  longitude: number
  radiusMeters: number
  hiddenModes: string[]
  authorization: string | undefined
}

export function fixturePath(fixture: NearbyFixture | StopBoardFixture): string {
  return join(fixturesDirectory, `${fixture}.json`)
}

export async function fixtureGeneratedAt(fixture: NearbyFixture | StopBoardFixture): Promise<number> {
  const { generatedAt } = generatedAtSchema.parse(JSON.parse(await readFile(fixturePath(fixture), 'utf8')))

  return Date.parse(generatedAt)
}

export function hiddenModesOfRequest(request: Request): KnownTransportMode[] {
  const { hiddenModes } = z.object({ hiddenModes: z.unknown() }).parse(request.postDataJSON())

  return hiddenModesSchema.parse(hiddenModes)
}

export function nearbyBoardAsTheServerAnswers(route: Route, board: NearbyBoard): NearbyBoard {
  const hiddenModes = hiddenModesOfRequest(route.request())

  return { ...withoutHiddenModes(board, hiddenModes), hiddenModes }
}

export async function nearbyBoardOf(fixture: NearbyFixture): Promise<NearbyBoard> {
  return nearbyBoardSchema.parse(JSON.parse(await readFile(fixturePath(fixture), 'utf8')))
}

export async function serveNearbyBoards(
  page: Page,
  first: NearbyFixture,
  others: readonly NearbyRoute[] = [],
): Promise<NearbyRequest[]> {
  await page.clock.install({ time: new Date(await fixtureGeneratedAt(first)) })
  const requests: NearbyRequest[] = []
  await page.route('**/v1/nearby', async (route) => {
    const body: unknown = route.request().postDataJSON()
    const position = nearbyRequestSchema.parse(body)
    requests.push({ ...position, authorization: (await route.request().headerValue('authorization')) ?? undefined })
    const fixture =
      others.find(
        (route) =>
          (route.latitude === undefined || route.latitude === position.latitude) &&
          (route.radiusMeters === undefined || route.radiusMeters === position.radiusMeters),
      )?.fixture ?? first
    await route.fulfill({ json: nearbyBoardAsTheServerAnswers(route, await nearbyBoardOf(fixture)) })
  })

  return requests
}

export async function serveNearbyBoard(page: Page, fixture: NearbyFixture): Promise<NearbyRequest[]> {
  return serveNearbyBoards(page, fixture)
}

export enum StopBoardFixture {
  Plainpalais = 'stop-board.plainpalais',
  CornavinTpg = 'stop-board.cornavin-tpg',
  VernierVillage = 'stop-board.vernier-village',
}

const stopBoardFileSchema = z.object({
  generatedAt: z.iso.datetime(),
  stops: z.array(z.object({ id: z.string(), name: z.string(), latitude: z.number(), longitude: z.number() }).loose()),
})

const stopSearchPathname = '/v1/stops/search'
const invalidRequestStatus = 400

function isStopSearchUrl(url: URL): boolean {
  return url.pathname === stopSearchPathname
}

export function isStopSearch(request: Request): boolean {
  return isStopSearchUrl(new URL(request.url()))
}

export function stopSearchOf(request: Request): StopSearchRequest | undefined {
  const parsed = stopSearchRequestSchema.safeParse(request.postDataJSON())

  return parsed.success ? parsed.data : undefined
}

function foldedForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
}

export async function serveStops(
  page: Page,
  boards: readonly StopBoardFixture[],
  { installClock }: { installClock: boolean },
): Promise<StopSearchRequest[]> {
  const files = await Promise.all(
    boards.map(async (board) => {
      const text = await readFile(join(fixturesDirectory, `${board}.json`), 'utf8')
      return { board, parsed: stopBoardFileSchema.parse(JSON.parse(text)) }
    }),
  )
  const first = files[0]
  if (installClock && first !== undefined) {
    await page.clock.install({ time: new Date(first.parsed.generatedAt) })
  }

  const searches: StopSearchRequest[] = []
  await page.route(isStopSearchUrl, async (route) => {
    const search = stopSearchOf(route.request())
    if (search === undefined) {
      await route.fulfill({
        status: invalidRequestStatus,
        json: { error: { code: ApiErrorCode.InvalidRequest, message: 'Invalid stop search' } },
      })
      return
    }

    searches.push(search)
    const folded = foldedForSearch(search.q)
    const matching = files
      .flatMap(({ parsed }) => parsed.stops)
      .filter((stop) => folded.length >= 2 && foldedForSearch(stop.name).includes(folded))
    const { position } = search
    const stops =
      position === undefined
        ? matching
        : matching.toSorted((first, second) => distanceMeters(position, first) - distanceMeters(position, second))
    await route.fulfill({ json: { stops } })
  })
  await page.route('**/v1/stops/*/departures*', async (route) => {
    const stopId = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[3] ?? '')
    const served = files.find(({ parsed }) => parsed.stops[0]?.id === stopId)
    if (served === undefined) {
      await route.fulfill({ status: 404, json: { error: { code: 'InvalidRequest', message: 'Unknown stop' } } })
    } else {
      await route.fulfill({ path: fixturePath(served.board), contentType: 'application/json' })
    }
  })

  return searches
}

export interface ServerFailure {
  status: number
  body: unknown
}

export type RouteAnswer = (route: Route) => Promise<void>

export function failureAnswer(failure: ServerFailure): RouteAnswer {
  return (route) => route.fulfill({ status: failure.status, json: failure.body })
}

export async function failNearbyRequestsWithStatus(page: Page, failure: ServerFailure): Promise<void> {
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', failureAnswer(failure))
}

export async function failStopBoardRequestsWithStatus(page: Page, failure: ServerFailure): Promise<void> {
  await page.unroute('**/v1/stops/*/departures*')
  await page.route('**/v1/stops/*/departures*', (route) =>
    route.fulfill({ status: failure.status, json: failure.body }),
  )
}

export interface StopSearches {
  queries: string[]
  failWith: (answer: RouteAnswer) => void
  answerFromTheStopList: () => void
}

const stopSearchAnswerDelayMilliseconds = 200

export async function controlStopSearches(page: Page): Promise<StopSearches> {
  const queries: string[] = []
  let failure: RouteAnswer | undefined
  await page.route(isStopSearchUrl, async (route) => {
    queries.push(stopSearchOf(route.request())?.q ?? '')
    const answer = failure
    await new Promise((resolve) => setTimeout(resolve, stopSearchAnswerDelayMilliseconds))

    if (answer === undefined) {
      await route.fallback()
    } else {
      await answer(route)
    }
  })

  return {
    queries,
    failWith: (answer) => {
      failure = answer
    },
    answerFromTheStopList: () => {
      failure = undefined
    },
  }
}

export async function serveFreshEmptyStopBoards(page: Page, board: StopBoardFixture): Promise<void> {
  const file = z.looseObject({}).parse(JSON.parse(await readFile(fixturePath(board), 'utf8')))
  await page.unroute('**/v1/stops/*/departures*')
  await page.route('**/v1/stops/*/departures*', async (route) => {
    const generatedAt = new Date(await page.evaluate(() => Date.now())).toISOString()
    await route.fulfill({ json: { ...file, departures: [], generatedAt } })
  })
}

export const networkFailureAnswer: RouteAnswer = (route) => route.abort('internetdisconnected')

export async function failNearbyRequestsWithNetworkError(page: Page): Promise<void> {
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', networkFailureAnswer)
}

export async function openActivated(page: Page): Promise<void> {
  await page.goto(`/#token=${accessToken}`)
}

const serverPaths = /^https?:\/\/[^/]+\/(v1\/|health(\?|$))/

export async function blockServerCalls(page: Page): Promise<void> {
  await page.route(serverPaths, (route) => route.abort('blockedbyclient'))
}

export async function endRoutes(page: Page): Promise<void> {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
}

export const test = base.extend<{
  blockUnroutedServerCalls: undefined
  blockOtherOrigins: undefined
  endRoutesWithTheTest: undefined
}>({
  blockUnroutedServerCalls: [
    async ({ page }, use) => {
      await blockServerCalls(page)
      await use(undefined)
    },
    { auto: true },
  ],
  blockOtherOrigins: [
    async ({ context, baseURL }, use) => {
      const appOrigin = new URL(baseURL ?? 'http://localhost').origin
      await context.route(
        (url) => url.origin !== appOrigin,
        (route) => route.abort('blockedbyclient'),
      )
      await use(undefined)
    },
    { auto: true },
  ],
  endRoutesWithTheTest: [
    async ({ context }, use) => {
      await use(undefined)
      await Promise.all(context.pages().map(endRoutes))
    },
    { auto: true },
  ],
})

export { expect } from '@playwright/test'
