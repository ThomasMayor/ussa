import { BoardView, TransportMode } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import {
  accessToken,
  expect,
  NearbyFixture,
  nearbyBoardAsTheServerAnswers,
  nearbyBoardOf,
  serveNearbyBoard,
  test,
} from './api-fixtures.ts'
import { holdNearbyRequests, modeToggle, rows } from './announcements.ts'
import { backFromSettings, openSettings } from './header.ts'
import { readStoredClientStore, refuseEveryStorageWrite, seedStoredText, storedText } from './store.ts'

const modes001 = [TransportMode.Bus, TransportMode.Tram, TransportMode.Train, TransportMode.Boat]

async function keptNearbyBoard() {
  const board = await nearbyBoardOf(NearbyFixture.CornavinBelAir)

  return {
    ...board,
    stops: board.stops.map(({ id, name, latitude, longitude, modes }) => ({ id, name, latitude, longitude, modes })),
  }
}

test.describe('002 client store (research R1, FR-007, data-model Client store)', () => {
  test('a store written by 001 upgrades with its token, its modes and its kept nearby board', async ({ page }) => {
    const lastBoard = await keptNearbyBoard()
    await seedStoredText(page, JSON.stringify({ schemaVersion: 1, accessToken, shownModes: modes001, lastBoard }))
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    const held = await holdNearbyRequests(page)

    await page.goto('/')

    await expect(rows(page).first()).toBeVisible()
    const board = await nearbyBoardOf(NearbyFixture.CornavinBelAir)
    held.release(async (route) => {
      await route.fulfill({ json: nearbyBoardAsTheServerAnswers(route, board) })
    })

    await expect.poll(async () => (await readStoredClientStore(page)).startChoice).toBeDefined()
    const stored = await readStoredClientStore(page)
    expect(stored.schemaVersion).toBe(1)
    expect(stored.accessToken).toBe(accessToken)
    expect(stored.shownModes).toEqual(modes001)
    expect(stored.lastBoard?.stops.map(({ id }) => id)).toEqual(lastBoard.stops.map(({ id }) => id))
    expect(stored.favourites).toEqual([])
    expect(stored.hiddenLines).toEqual([])
    expect(stored.boardView).toBe(BoardView.ByLine)
  })

  test('corrupt 002 fields fall back alone, and the token and modes stay (extends AS-9.5)', async ({ page }) => {
    await seedStoredText(
      page,
      JSON.stringify({
        schemaVersion: 1,
        accessToken,
        shownModes: modes001,
        favourites: 'garbage',
        hiddenLines: { lineIds: 'x' },
        boardView: 'Sideways',
        startChoice: { kind: 'Elsewhere' },
      }),
    )
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)

    await page.goto('/')

    await expect(rows(page).first()).toBeVisible()
    expect(requests[0]?.hiddenModes).toEqual([TransportMode.CableTransport])
    expect(requests[0]?.authorization).toBe(`Bearer ${accessToken}`)
    await expect.poll(async () => (await readStoredClientStore(page)).startChoice).toBeDefined()
    const stored = await readStoredClientStore(page)
    expect(stored.accessToken).toBe(accessToken)
    expect(stored.shownModes).toEqual(modes001)
    expect(stored.favourites).toEqual([])
    expect(stored.hiddenLines).toEqual([])
    expect(stored.boardView).toBe(BoardView.ByLine)
  })

  test("a refused write of 001's mode toggle, now in Paramètres, keeps the choice for the session and changes nothing else", async ({
    page,
  }) => {
    const seeded = JSON.stringify({
      schemaVersion: 1,
      accessToken,
      shownModes: [TransportMode.Bus, TransportMode.Tram],
    })
    await seedStoredText(page, seeded)
    await refuseEveryStorageWrite(page)
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await page.goto('/')
    await expect(rows(page).first()).toBeVisible()

    await openSettings(page)
    await modeToggle(page, t('mode.tram')).tap()

    await expect(modeToggle(page, t('mode.tram'))).toHaveAttribute('aria-pressed', 'false')
    await backFromSettings(page)
    await expect.poll(() => requests.at(-1)?.hiddenModes).toContain(TransportMode.Tram)
    expect(await storedText(page)).toBe(seeded)

    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await expect(modeToggle(page, t('mode.tram'))).toHaveAttribute('aria-pressed', 'true')
  })
})
