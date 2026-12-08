import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  answerWithBoardOfAge,
  boardAnswerOfAge,
  departures,
  holdGeolocation,
  holdNearbyRequests,
  pickStopThroughTheSearch,
  refreshOnce,
  rows,
  waitForFrames,
} from './announcements.ts'
import {
  expect,
  fixturePath,
  NearbyFixture,
  nearbyBoardOf,
  openActivated,
  type RouteAnswer,
  serveNearbyBoard,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import {
  arrivesInRow,
  arrivesOf,
  createdCount,
  expectTheEarliestShown,
  fastForwardTo,
  fixtureTimePlus,
  heldStopBoards,
  identityOf,
  type LeavingDeparture,
  leavesOf,
  leavingRow,
  Motion,
  outlineTransitions,
  placeholderShimmers,
  recordCreatedAnimations,
  runClockUntilDeparted,
  runningAnimationCount,
  serveFreshStopBoard,
  sweeps,
} from './motion.ts'
import { departureCells, expectTheByLineView, openFreshBoardAt } from './row-layout.ts'

const champelFromBelAir: LeavingDeparture = {
  fixture: NearbyFixture.CornavinBelAir,
  lineCode: '3',
  destination: 'Crêts-de-Champel',
  tripId: '2026-11-19|ch:1:sjyid:100680:HAS-26-03-0-Lun-Ven-33844531',
  stopId: 'ch:1:sloid:87387',
  timetabledAt: '2026-11-19T06:31:00Z',
}

const vessyFromBelAir: LeavingDeparture = {
  fixture: NearbyFixture.CornavinBelAir,
  lineCode: '7',
  destination: 'Vessy, Grands-Esserts',
  tripId: '2026-11-19|ch:1:sjyid:100680:HAS-26-07-7-Lun-Ven-34989038',
  stopId: 'ch:1:sloid:87387',
  timetabledAt: '2026-11-19T06:35:00Z',
}

const annemasseFromBelAir: LeavingDeparture = {
  fixture: NearbyFixture.CornavinBelAir,
  lineCode: '17',
  destination: 'Annemasse, Perrier-Aubrac',
  tripId: '2026-11-19|ch:1:sjyid:100680:HAS-26-17-81-Lun-Ven-36300215',
  stopId: 'ch:1:sloid:87387',
  timetabledAt: '2026-11-19T06:35:00Z',
}

const meyrinFromCornavin: LeavingDeparture = {
  fixture: StopBoardFixture.CornavinTpg,
  lineCode: '14',
  destination: 'Meyrin-Gravière',
  tripId: '2026-11-19|ch:1:sjyid:100680:HAS-26-14-81-Lun-Ven-36301052',
  stopId: 'ch:1:sloid:87057',
  timetabledAt: '2026-11-19T06:33:00Z',
}

const belAirWalkMeters = 360
const openedBeforeChampelLeavesSeconds = 60
const openedBeforeAnnemasseLeavesSeconds = 180
const jumpPastChampelSeconds = 112
const boardTickMilliseconds = 15_000
const ticksAfterTheLeave = 2

async function expectOneLeaveAndOneArrive(page: Page, leaving: LeavingDeparture): Promise<void> {
  await expect(
    leavingRow(page, leaving).locator(':scope > .way-out-row > .way-out-times .departure-token-next'),
  ).toHaveCount(1)
  await expect
    .poll(async () =>
      (await leavesOf(page, identityOf(leaving))).map(({ classes }) => classes.includes('departed-mark')),
    )
    .toEqual([true])
  await expect
    .poll(async () =>
      (await arrivesInRow(page, leaving)).map(({ classes }) => classes.includes('departure-token-next')),
    )
    .toEqual([true])
}

async function expectNothingMoreAfterTheNextTicks(page: Page, leaving: LeavingDeparture): Promise<void> {
  const [arrive] = await arrivesInRow(page, leaving)
  for (let tick = 0; tick < ticksAfterTheLeave; tick += 1) {
    await page.clock.runFor(boardTickMilliseconds)
    await waitForFrames(page)
  }

  expect(await leavesOf(page, identityOf(leaving))).toHaveLength(1)
  expect(await arrivesOf(page, arrive?.departure ?? null)).toHaveLength(1)
}

interface MotionCounts {
  leaves: number
  arrives: number
}

async function motionCounts(page: Page): Promise<MotionCounts> {
  return { leaves: await createdCount(page, Motion.Leave), arrives: await createdCount(page, Motion.Arrive) }
}

async function switchView(page: Page, name: string): Promise<void> {
  const segment = page.getByRole('group', { name: t('board.view') }).getByRole('button', { name, exact: true })
  await segment.tap()
  await expect(segment).toHaveAttribute('aria-pressed', 'true')
  await waitForFrames(page)
}

async function unfoldUntilADepartedMarkIsRevealed(page: Page): Promise<void> {
  const toggles = departures(page).locator('.other-stops-toggle')
  const revealedMarks = departures(page).locator('.other-stops .departed-mark')
  const count = await toggles.count()
  for (let index = 0; index < count && (await revealedMarks.count()) === 0; index += 1) {
    const toggle = toggles.nth(index)
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  }

  await expect(revealedMarks.first()).toBeVisible()
  await waitForFrames(page)
}

async function tapTheDataAge(page: Page): Promise<void> {
  const answered = page.waitForResponse('**/v1/nearby')
  await page.locator('.board-header .data-age').tap()
  await answered
  await waitForFrames(page)
}

async function expectNoAnimationAndNoOutlineTransition(page: Page): Promise<void> {
  expect(await runningAnimationCount(page)).toBe(0)
  expect(await outlineTransitions(page)).toEqual([])
}

async function expectNoMotionCreated(page: Page): Promise<void> {
  expect(await motionCounts(page)).toEqual({ leaves: 0, arrives: 0 })
  expect(await sweeps(page)).toEqual([])
}

function stopBoardAnswer(board: StopBoardFixture): RouteAnswer {
  return (route) => route.fulfill({ path: fixturePath(board), contentType: 'application/json' })
}

test.describe('Departure leaving motion (FR-035, decision 27, T163)', () => {
  test('plays one leave on the departed mark and one arrive on the pill when the earliest shown departure of a two-hub board row (360 m and 370 m walks) leaves, and nothing more on the next ticks', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, openedBeforeChampelLeavesSeconds)
    await expectTheByLineView(page)

    const champel = leavingRow(page, champelFromBelAir)
    await expect(champel.locator('.way-out-distance')).toHaveText(
      t('board.walkingDistance', { meters: belAirWalkMeters }),
    )
    await expectTheEarliestShown(page, champelFromBelAir)
    await expect(departureCells(champel).first()).toHaveClass(/departure-token-too-late/)

    await runClockUntilDeparted(page, champelFromBelAir)
    await expectOneLeaveAndOneArrive(page, champelFromBelAir)
    await expectNothingMoreAfterTheNextTicks(page, champelFromBelAir)
  })

  test.describe('on a stop board', () => {
    test.use({ permissions: [] })

    test('plays one leave on the departed mark and one arrive on the pill when the earliest shown departure of a stop board row leaves, and nothing more on the next ticks', async ({
      page,
    }) => {
      await recordCreatedAnimations(page)
      await pickStopThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin', () =>
        serveFreshStopBoard(page, StopBoardFixture.CornavinTpg),
      )
      await expect(rows(page).first()).toBeVisible()

      await expectTheEarliestShown(page, meyrinFromCornavin)
      await expect(departureCells(leavingRow(page, meyrinFromCornavin)).first()).not.toHaveClass(
        /departure-token-too-late/,
      )

      await runClockUntilDeparted(page, meyrinFromCornavin)
      await expectOneLeaveAndOneArrive(page, meyrinFromCornavin)
      await expectNothingMoreAfterTheNextTicks(page, meyrinFromCornavin)
    })
  })

  test('plays no leave and no arrive when the board mounts again on a reload, with the departed mark already shown', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, openedBeforeAnnemasseLeavesSeconds)
    await expectTheEarliestShown(page, annemasseFromBelAir)
    await runClockUntilDeparted(page, annemasseFromBelAir)
    await expect.poll(async () => (await leavesOf(page, identityOf(annemasseFromBelAir))).length).toBe(1)

    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    await runClockUntilDeparted(page, annemasseFromBelAir)
    expect(await motionCounts(page)).toEqual({ leaves: 0, arrives: 0 })

    await page.clock.runFor(boardTickMilliseconds)
    await waitForFrames(page)
    expect(await leavesOf(page, identityOf(annemasseFromBelAir))).toEqual([])
    expect(await arrivesInRow(page, annemasseFromBelAir)).toEqual([])
  })

  test('plays no new leave and no new arrive when rows unfold their other stops or the view switches right after a leave', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, openedBeforeAnnemasseLeavesSeconds)
    await expectTheEarliestShown(page, annemasseFromBelAir)
    await runClockUntilDeparted(page, annemasseFromBelAir)
    await expectOneLeaveAndOneArrive(page, annemasseFromBelAir)
    const afterTheLeave = await motionCounts(page)

    await unfoldUntilADepartedMarkIsRevealed(page)
    expect(await motionCounts(page)).toEqual(afterTheLeave)

    await switchView(page, t('board.view.byStop'))
    expect(await motionCounts(page)).toEqual(afterTheLeave)

    await switchView(page, t('board.view.byLine'))
    await expectTheByLineView(page)
    expect(await motionCounts(page)).toEqual(afterTheLeave)
  })

  test('plays no leave for a departure that left during a clock jump longer than 35 s, then plays the next one', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, openedBeforeChampelLeavesSeconds)
    await expectTheEarliestShown(page, champelFromBelAir)

    await fastForwardTo(page, await fixtureTimePlus(NearbyFixture.CornavinBelAir, jumpPastChampelSeconds))
    await runClockUntilDeparted(page, champelFromBelAir)
    expect(await leavesOf(page, identityOf(champelFromBelAir))).toEqual([])
    expect(await arrivesInRow(page, champelFromBelAir)).toEqual([])

    await expectTheEarliestShown(page, vessyFromBelAir)
    await runClockUntilDeparted(page, vessyFromBelAir)
    await expectOneLeaveAndOneArrive(page, vessyFromBelAir)
    expect(await leavesOf(page, identityOf(champelFromBelAir))).toEqual([])
  })
})

test.describe('Fresh-data sweep (FR-035, decision 36, T163)', () => {
  test('sweeps once when fresh data answers a tap on the data age, never on the first board, the silent 60 s refresh or a view switch', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, 0)
    await waitForFrames(page)
    expect(await sweeps(page)).toEqual([])

    const board = await nearbyBoardOf(NearbyFixture.CornavinBelAir)
    const withoutAnnemasse = {
      ...board,
      departures: board.departures.filter(({ lineCode }) => lineCode !== annemasseFromBelAir.lineCode),
    }
    await expect(leavingRow(page, annemasseFromBelAir)).toHaveCount(1)
    await page.unroute('**/v1/nearby')
    await page.route('**/v1/nearby', answerWithBoardOfAge(page, withoutAnnemasse, 0))

    await refreshOnce(page, '01:01')
    await expect(leavingRow(page, annemasseFromBelAir)).toHaveCount(0)
    await expect(page.locator('.board-header .data-age')).toHaveText(t('board.live'))
    await waitForFrames(page)
    expect(await sweeps(page)).toEqual([])

    await tapTheDataAge(page)
    await expect
      .poll(async () => (await sweeps(page)).map(({ classes }) => classes.includes('fresh-sweep-bar')))
      .toEqual([true])

    await switchView(page, t('board.view.byStop'))
    await switchView(page, t('board.view.byLine'))
    expect(await sweeps(page)).toHaveLength(1)
  })
})

test.describe('Reduced motion (FR-035, decisions 27 and 36, Round 3: no blanket transition rule, T163)', () => {
  test.use({ reducedMotion: 'reduce' })

  test('runs no animation and no outline transition on the two-hub board, through a departure leaving and a tapped refresh', async ({
    page,
  }) => {
    await recordCreatedAnimations(page)
    await openFreshBoardAt(page, NearbyFixture.CornavinBelAir, openedBeforeChampelLeavesSeconds)
    await expect(page.locator('.board-scroller .fresh-sweep-bar')).toHaveCount(1)
    await expectNoAnimationAndNoOutlineTransition(page)

    await expectTheEarliestShown(page, champelFromBelAir)
    await runClockUntilDeparted(page, champelFromBelAir)
    await expect(
      leavingRow(page, champelFromBelAir).locator(`.departed-mark[data-departure="${identityOf(champelFromBelAir)}"]`),
    ).toHaveCount(1)
    await expectNoAnimationAndNoOutlineTransition(page)
    await expectNoMotionCreated(page)

    await tapTheDataAge(page)
    await expectNoAnimationAndNoOutlineTransition(page)
    await expectNoMotionCreated(page)
  })

  test('keeps the loading placeholders of the locating card still, with no outline transition', async ({ page }) => {
    await holdGeolocation(page)
    await openActivated(page)
    await expect(page.getByRole('heading', { name: t('state.locating.title') })).toBeVisible()

    await expect(page.locator('.loading-placeholders')).toHaveCount(1)
    await waitForFrames(page)
    await expectNoAnimationAndNoOutlineTransition(page)
  })

  test('keeps the loading placeholders of the nearby loading card still, with no outline transition', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    const held = await holdNearbyRequests(page)
    await openActivated(page)
    await expect(page.getByRole('heading', { name: t('state.loading.title') })).toBeVisible()

    await expect(page.locator('.loading-placeholders')).toHaveCount(1)
    await waitForFrames(page)
    await expectNoAnimationAndNoOutlineTransition(page)
    held.release(await boardAnswerOfAge(page, NearbyFixture.CornavinBelAir, 0))
    await expect(rows(page).first()).toBeVisible()
  })

  test.describe('on a stop board', () => {
    test.use({ permissions: [] })

    test('keeps the loading placeholders of the stop loading card still, with no outline transition', async ({
      page,
    }) => {
      const stopBoards = heldStopBoards(page)
      await pickStopThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin', stopBoards.hold)
      await expect(page.getByRole('heading', { name: t('state.loading.title') })).toBeVisible()

      await expect(page.locator('.loading-placeholders')).toHaveCount(1)
      await waitForFrames(page)
      await expectNoAnimationAndNoOutlineTransition(page)
      stopBoards.release(stopBoardAnswer(StopBoardFixture.CornavinTpg))
    })
  })
})

test.describe('Loading placeholders (FR-035, T163)', () => {
  test('shimmer through endless CSS keyframes on the locating card when motion is not reduced', async ({ page }) => {
    await holdGeolocation(page)
    await openActivated(page)
    await expect(page.getByRole('heading', { name: t('state.locating.title') })).toBeVisible()

    await expect.poll(() => placeholderShimmers(page)).toBeGreaterThan(0)
  })
})
