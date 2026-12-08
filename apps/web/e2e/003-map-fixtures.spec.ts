import { ApiErrorCode, boxAround, mapStopsResponseSchema } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { accessToken, expect, openActivated, serveNearbyBoard, NearbyFixture, test } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { MapStopsFixture, mapStopsOf, serveMap } from './map-fixtures.ts'

const belAir = { latitude: 46.20473053612, longitude: 6.14304938909 }

async function askFromThePage(page: Page, path: string, body?: unknown): Promise<{ status: number; text: string }> {
  return page.evaluate(
    async ([url, token, payload]) => {
      const response = await fetch(url, {
        method: payload === null ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(payload === null ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(payload === null ? {} : { body: payload }),
      })

      return { status: response.status, text: await response.text() }
    },
    [path, accessToken, body === undefined ? null : JSON.stringify(body)] as const,
  )
}

test('the test browser can draw the map: WebGL2 is there, with the graphics chip or with E2E_RENDERER=cpu', async ({
  page,
}) => {
  await page.goto('/')
  const drawsWebGl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null)

  expect(
    drawsWebGl2,
    'No WebGL2 in the test browser: on a machine without a usable graphics chip, run E2E_RENDERER=cpu pnpm e2e',
  ).toBe(true)
})

test.describe('003 map fixtures (T042: the mocked /v1/map-stops and /v1/map/tiles of the map specs)', () => {
  test.beforeEach(async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
  })

  test('the map stops of a box are answered as the server answers them, platforms included, and the box is recorded', async ({
    page,
  }) => {
    const requests = await serveMap(page)
    const box = boxAround(belAir, 300)

    const answer = await askFromThePage(page, '/v1/map-stops', box)
    const { stops } = mapStopsResponseSchema.parse(JSON.parse(answer.text))
    const belAirStops = await mapStopsOf(MapStopsFixture.BelAir)

    expect(answer.status).toBe(200)
    expect(stops[0]).toMatchObject({ id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' })
    expect(stops[0]?.platforms.map(({ designation }) => designation)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Z'])
    expect(stops.length).toBeGreaterThan(3)
    expect(stops.length).toBeLessThan(belAirStops.length)
    expect(requests.stopBoxes).toEqual([box])
  })

  test('a box out of the rules is refused, and tiles that were not recorded answer as the server answers them', async ({
    page,
  }) => {
    const requests = await serveMap(page)

    expect((await askFromThePage(page, '/v1/map-stops', { ...boxAround(belAir, 300), north: 48 })).status).toBe(400)
    expect(await askFromThePage(page, '/v1/map/tiles/14/1/1')).toEqual({
      status: 404,
      text: JSON.stringify({ error: { code: ApiErrorCode.InvalidRequest, message: 'Not found' } }),
    })
    expect(await askFromThePage(page, '/v1/map/tiles/14/8473/5815')).toEqual({
      status: 503,
      text: JSON.stringify({ error: { code: ApiErrorCode.MapUnavailable, message: 'The map is unavailable' } }),
    })
    expect((await askFromThePage(page, '/v1/map/tiles/14/8471/5815')).status).toBe(200)
    expect(requests.tiles).toEqual(['14-1-1', '14-8473-5815', '14-8471-5815'])
    expect(requests.stopBoxes).toEqual([])
  })

  test('the two fixtures hold the stops around Bel-Air and around Cornavin, each with its platforms', async () => {
    const belAirStops = await mapStopsOf(MapStopsFixture.BelAir)
    const cornavinStops = await mapStopsOf(MapStopsFixture.Cornavin)

    expect(belAirStops[0]?.name).toBe('Genève, Bel-Air')
    expect(cornavinStops[0]?.name).toBe('Genève, gare Cornavin')
    expect(cornavinStops.find(({ name }) => name === 'Genève')?.platforms).toHaveLength(9)
    expect(belAirStops.every(({ platforms }) => platforms.length > 0)).toBe(true)
  })
})
