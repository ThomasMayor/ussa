import {
  BoardView,
  type ClientStore,
  defaultClientStore,
  type HiddenLine,
  isKnownTransportMode,
  sortHiddenLines,
  TransportMode,
} from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { modeLabel } from '../src/board/mode-label.ts'
import { hideFractionOfRow } from '../src/board/row-swipe.ts'
import { t } from '../src/i18n/t.ts'
import { accessToken, expect, NearbyFixture, nearbyBoardOf, openActivated, serveNearbyBoard } from './api-fixtures.ts'
import { departures, rows, stopGroups } from './announcements.ts'
import { holdRow, type HeldTouch, signedPixels, SwipeDirection, swipeRow } from './gestures.ts'
import { openSettings } from './header.ts'
import { seedClientStore } from './store.ts'

export const tram14: HiddenLine = { lineIds: ['ojp:91014:D'], lineCode: '14', mode: TransportMode.Tram }
export const absentBus1: HiddenLine = { lineIds: ['ojp:92001:S'], lineCode: '1', mode: TransportMode.Bus }

const pastThePointMarginPixels = 40
const beforeThePointMarginPixels = 60

function escapedForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function rowsOfLineIn(page: Page, scope: Locator, lineCode: string): Locator {
  return scope
    .locator('li.way-out')
    .filter({ has: page.locator('.line-code', { hasText: new RegExp(`^${escapedForPattern(lineCode)}$`) }) })
}

export function rowsOfLine(page: Page, lineCode: string): Locator {
  return rowsOfLineIn(page, page.locator('main'), lineCode)
}

export function byLineRowsOfLine(page: Page, lineCode: string): Locator {
  return rowsOfLineIn(page, departures(page), lineCode)
}

export function byStopRowsOfLine(page: Page, lineCode: string): Locator {
  return rowsOfLineIn(page, stopGroups(page), lineCode)
}

export function lineActionsControl(scope: Page | Locator, line: HiddenLine): Locator {
  return scope.getByRole('button', {
    name: t('board.line.actions', { mode: modeLabel(line.mode), line: line.lineCode }),
    exact: true,
  })
}

export function hideLineControl(scope: Page | Locator, line: HiddenLine): Locator {
  return scope.getByRole('button', { name: t('board.line.hide', { line: line.lineCode }), exact: true })
}

export function showLineControl(page: Page, line: HiddenLine): Locator {
  return page.getByRole('button', {
    name: t('settings.lines.showName', { line: line.lineCode, mode: modeLabel(line.mode) }),
    exact: true,
  })
}

export function hiddenLinesHeading(page: Page): Locator {
  return page.getByRole('heading', { level: 2, name: t('settings.lines.title'), exact: true })
}

export function hiddenLinesList(page: Page): Locator {
  return page.getByRole('list', { name: t('settings.lines.title'), exact: true })
}

export function hiddenLineItems(page: Page): Locator {
  return hiddenLinesList(page).getByRole('listitem')
}

export function hiddenLineItemText(line: HiddenLine): string {
  return t('settings.lines.item', { mode: modeLabel(line.mode), line: line.lineCode })
}

export function boardNotice(page: Page): Locator {
  return page.locator('.board-notice')
}

export function swipeUnderlay(row: Locator): Locator {
  return row.locator(':scope > .swipe-underlay')
}

export function swipeChip(row: Locator): Locator {
  return row.locator(':scope > .swipe-chip')
}

export async function rowWidthOf(row: Locator): Promise<number> {
  const box = await row.boundingBox()
  if (box === null) {
    throw new Error('The row has no box')
  }

  return box.width
}

export async function pastThePoint(row: Locator): Promise<number> {
  return Math.round((await rowWidthOf(row)) * hideFractionOfRow) + pastThePointMarginPixels
}

export async function beforeThePoint(row: Locator): Promise<number> {
  return Math.round((await rowWidthOf(row)) * hideFractionOfRow) - beforeThePointMarginPixels
}

export async function rowOffsetOf(row: Locator): Promise<number> {
  return row
    .locator(':scope > .way-out-row')
    .evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).e)
}

export async function swipeRowPastThePoint(
  page: Page,
  row: Locator,
  direction: SwipeDirection = SwipeDirection.Left,
): Promise<void> {
  await swipeRow(page, row, signedPixels(direction, await pastThePoint(row)))
}

export async function holdRowPastThePoint(
  page: Page,
  row: Locator,
  direction: SwipeDirection = SwipeDirection.Left,
): Promise<HeldTouch> {
  const dx = signedPixels(direction, await pastThePoint(row))
  const held = await holdRow(page, row, dx)
  await held.moveBy(dx)

  return held
}

export function storeWithHiddenLines(
  hiddenLines: readonly HiddenLine[],
  boardView: BoardView = BoardView.ByLine,
): ClientStore {
  return { ...defaultClientStore(), accessToken, hiddenLines: [...hiddenLines], boardView }
}

export async function hiddenLinesOfFixture(
  fixture: NearbyFixture,
  isHidden: (stopId: string, lineCode: string) => boolean,
): Promise<HiddenLine[]> {
  const board = await nearbyBoardOf(fixture)
  const lines = new Map<string, HiddenLine>()

  for (const departure of board.departures) {
    const { mode, lineCode, lineId, stopId } = departure

    if (!isKnownTransportMode(mode) || !isHidden(stopId, lineCode)) {
      continue
    }

    const key = `${mode} ${lineCode}`
    const line = lines.get(key) ?? { lineIds: [], lineCode, mode }

    if (!line.lineIds.includes(lineId)) {
      line.lineIds.push(lineId)
    }

    lines.set(key, line)
  }

  return sortHiddenLines([...lines.values()]).map((line) => ({ ...line, lineIds: line.lineIds.toSorted() }))
}

export const genevaStationId = 'ch:1:sloid:1008'
export const annemasseLastShownLine = '17'

export async function stationLinesOfCornavinBoth(): Promise<HiddenLine[]> {
  return hiddenLinesOfFixture(NearbyFixture.CornavinBoth, (stopId) => stopId === genevaStationId)
}

export async function annemasseLinesBut(lineCode: string): Promise<HiddenLine[]> {
  return hiddenLinesOfFixture(NearbyFixture.AnnemasseDeffaugt, (_, code) => code !== lineCode)
}

export async function everyAnnemasseLine(): Promise<HiddenLine[]> {
  return hiddenLinesOfFixture(NearbyFixture.AnnemasseDeffaugt, () => true)
}

export async function openWithHiddenLines(
  page: Page,
  fixture: NearbyFixture,
  hiddenLines: readonly HiddenLine[],
  boardView: BoardView = BoardView.ByLine,
): Promise<void> {
  await seedClientStore(page, storeWithHiddenLines(hiddenLines, boardView))
  await serveNearbyBoard(page, fixture)
  await page.goto('/')
}

export async function openBelAirWithTram14Hidden(page: Page): Promise<void> {
  await openWithHiddenLines(page, NearbyFixture.BelAir, [tram14])
  await expect(rows(page).first()).toBeVisible()
  await expect(boardNotice(page)).toHaveText(t('board.lineHidden', { line: tram14.lineCode }))
}

export async function openEveryLineHidden(page: Page): Promise<void> {
  await openWithHiddenLines(page, NearbyFixture.AnnemasseDeffaugt, await everyAnnemasseLine())
  await expect(page.locator('.state-title')).toHaveText(t('state.allLinesHidden.title'))
}

export async function openByStopWithTheStationLinesHidden(page: Page): Promise<void> {
  await openWithHiddenLines(page, NearbyFixture.CornavinBoth, await stationLinesOfCornavinBoth(), BoardView.ByStop)
  await expect(stopGroups(page).locator('.stop-empty')).toHaveText(t('board.stopOnlyHiddenLines'))
}

export async function openSettingsWithHiddenLines(page: Page): Promise<void> {
  await openWithHiddenLines(page, NearbyFixture.BelAir, [tram14, absentBus1])
  await expect(rows(page).first()).toBeVisible()
  await openSettings(page)
  await expect(hiddenLineItems(page)).toHaveCount(2)
}

export async function openTheLineStrip(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  const badge = lineActionsControl(page, tram14).first()
  await badge.tap()
  await expect(badge).toHaveAttribute('aria-expanded', 'true')
  await expect(hideLineControl(page, tram14)).toBeVisible()
}
