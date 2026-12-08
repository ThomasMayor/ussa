import { type KnownTransportMode, never } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { modeLabel } from '../src/board/mode-label.ts'
import { t } from '../src/i18n/t.ts'
import { modeToggle } from './announcements.ts'
import { expect } from './api-fixtures.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'

export enum HeaderLayout {
  OneLine = 'OneLine',
  TwoLines = 'TwoLines',
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const rowTolerancePixels = 4
const edgeTolerancePixels = 1
const overlapTolerancePixels = 0.5

export function nearbyHeader(page: Page): Locator {
  return page.locator('header.board-header.nearby-header')
}

export function brandHeader(page: Page): Locator {
  return page.locator('header.board-header.brand-header')
}

export function stopHeader(page: Page): Locator {
  return page.locator('header.board-header.stop-header')
}

export function nearbyHeaderHouse(page: Page): Locator {
  return nearbyHeader(page).getByRole('button', { name: t('start.title'), exact: true })
}

export function headerDataAge(page: Page): Locator {
  return nearbyHeader(page).locator('button.data-age')
}

export function nearbyHeaderSearch(page: Page): Locator {
  return nearbyHeader(page).getByRole('button', { name: t('search.placeholder'), exact: true })
}

export function headerViewSwitch(page: Page): Locator {
  return nearbyHeader(page).getByRole('group', { name: t('board.view') })
}

export function menuControl(page: Page): Locator {
  return page.getByRole('button', { name: t('menu.open'), exact: true })
}

export function menuPanel(page: Page): Locator {
  return page.getByRole('navigation', { name: t('menu.open'), exact: true })
}

export function menuEntry(page: Page, name: string): Locator {
  return menuPanel(page).getByRole('button', { name, exact: true })
}

export function settingsHeading(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: t('settings.title'), exact: true })
}

export async function openTheMenu(page: Page): Promise<void> {
  await menuControl(page).tap()
  await expect(menuPanel(page)).toBeVisible()
  await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'true')
}

export async function openSettings(page: Page): Promise<void> {
  await openTheMenu(page)
  await menuEntry(page, t('settings.title')).tap()
  await expect(settingsHeading(page)).toBeFocused()
}

export async function changeAModeInThreeTaps(page: Page): Promise<void> {
  await menuControl(page).tap()
  await menuEntry(page, t('settings.title')).tap()
  await modeToggle(page, t('mode.train')).tap()

  await expect(settingsHeading(page)).toBeVisible()
  await expect(modeToggle(page, t('mode.train'))).toHaveAttribute('aria-pressed', 'false')
}

export async function backFromSettings(page: Page): Promise<void> {
  await page.goBack()
  await expect(settingsHeading(page)).toHaveCount(0)
  await expect(menuControl(page)).toBeFocused()
}

export async function backFromSettingsOnceAnswered(page: Page): Promise<void> {
  const answered = page.waitForResponse('**/v1/nearby')
  await backFromSettings(page)
  await answered
}

export async function hideModes(page: Page, modes: readonly KnownTransportMode[]): Promise<void> {
  for (const mode of modes) {
    await modeToggle(page, modeLabel(mode)).tap()
    await expect(modeToggle(page, modeLabel(mode))).toHaveAttribute('aria-pressed', 'false')
  }
}

export function failureBanner(page: Page): Locator {
  return page.locator('button.status-banner')
}

export async function rectOf(locator: Locator): Promise<Rect> {
  return locator.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect()

    return { left, top, right, bottom }
  })
}

function verticalCentre(rect: Rect): number {
  return (rect.top + rect.bottom) / 2
}

function described(rect: Rect): string {
  return [rect.left, rect.top, rect.right, rect.bottom].map((edge) => edge.toFixed(1)).join(',')
}

export function isInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.left >= outer.left - edgeTolerancePixels &&
    inner.top >= outer.top - edgeTolerancePixels &&
    inner.right <= outer.right + edgeTolerancePixels &&
    inner.bottom <= outer.bottom + edgeTolerancePixels
  )
}

export function intersects(first: Rect, second: Rect): boolean {
  return (
    first.left < second.right - overlapTolerancePixels &&
    second.left < first.right - overlapTolerancePixels &&
    first.top < second.bottom - overlapTolerancePixels &&
    second.top < first.bottom - overlapTolerancePixels
  )
}

export function onOneRow(first: Rect, second: Rect): boolean {
  return Math.abs(verticalCentre(first) - verticalCentre(second)) <= rowTolerancePixels
}

export function sharesARow(first: Rect, second: Rect): boolean {
  return first.top < second.bottom && second.top < first.bottom
}

export function isLeftOf(first: Rect, second: Rect): boolean {
  return first.right <= second.left + edgeTolerancePixels
}

export interface NamedRect {
  name: string
  rect: Rect
}

export function problemsOfOrderOnOneRow(parts: readonly NamedRect[]): string[] {
  return parts.slice(1).flatMap((part, index) => {
    const before = parts[index]
    if (before === undefined) {
      return []
    }

    return [
      ...(onOneRow(before.rect, part.rect)
        ? []
        : [`${before.name} [${described(before.rect)}] and ${part.name} [${described(part.rect)}] are not on one row`]),
      ...(isLeftOf(before.rect, part.rect) ? [] : [`${before.name} is not left of ${part.name}`]),
    ]
  })
}

export function problemsInside(parts: readonly NamedRect[], outer: NamedRect): string[] {
  return parts.flatMap((part) =>
    isInside(part.rect, outer.rect)
      ? []
      : [`${part.name} [${described(part.rect)}] is outside ${outer.name} [${described(outer.rect)}]`],
  )
}

export function problemsOfOverlap(part: NamedRect, others: readonly NamedRect[]): string[] {
  return others.flatMap((other) => (intersects(part.rect, other.rect) ? [`${part.name} overlaps ${other.name}`] : []))
}

function belowTheFirstLine(parts: readonly NamedRect[], firstLineBottom: number): string[] {
  return parts.flatMap((part) =>
    part.rect.top >= firstLineBottom - edgeTolerancePixels
      ? []
      : [`${part.name} [${described(part.rect)}] is not below the first line (bottom ${firstLineBottom.toFixed(1)})`],
  )
}

function inTheRightHalf(parts: readonly NamedRect[], outer: NamedRect): string[] {
  const middle = (outer.rect.left + outer.rect.right) / 2

  return parts.flatMap((part) =>
    part.rect.left >= middle ? [] : [`${part.name} [${described(part.rect)}] is not pushed to the right`],
  )
}

function problemsOfSharedRows(pairs: readonly (readonly [NamedRect, NamedRect])[]): string[] {
  return pairs.flatMap(([first, second]) =>
    sharesARow(first.rect, second.rect)
      ? []
      : [`${first.name} [${described(first.rect)}] and ${second.name} [${described(second.rect)}] share no row`],
  )
}

function problemsOfOrder(parts: readonly NamedRect[]): string[] {
  return parts.slice(1).flatMap((part, index) => {
    const before = parts[index]
    if (before === undefined || isLeftOf(before.rect, part.rect)) {
      return []
    }

    return [`${before.name} is not left of ${part.name}`]
  })
}

function nearbyLineProblems(
  layout: HeaderLayout,
  house: NamedRect,
  age: NamedRect,
  view: NamedRect,
  search: NamedRect,
  menu: NamedRect,
): string[] {
  switch (layout) {
    case HeaderLayout.OneLine:
      return problemsOfOrderOnOneRow([house, age, view, search, menu])
    case HeaderLayout.TwoLines: {
      const startsTheSecondLine =
        view.rect.left < age.rect.left - edgeTolerancePixels
          ? []
          : [`the view switch [${described(view.rect)}] does not start the second line under the house`]

      return [
        ...problemsOfOrderOnOneRow([house, age]),
        ...problemsOfOrderOnOneRow([view, search, menu]),
        ...belowTheFirstLine([view, search, menu], Math.max(house.rect.bottom, age.rect.bottom)),
        ...startsTheSecondLine,
      ]
    }
    default:
      return never(layout)
  }
}

export async function nearbyHeaderProblems(page: Page, layout: HeaderLayout): Promise<string[]> {
  const header = { name: 'header', rect: await rectOf(nearbyHeader(page)) }
  const house = { name: 'house', rect: await rectOf(nearbyHeaderHouse(page)) }
  const age = { name: 'data age', rect: await rectOf(headerDataAge(page)) }
  const view = { name: 'view switch', rect: await rectOf(headerViewSwitch(page)) }
  const search = { name: 'search', rect: await rectOf(nearbyHeaderSearch(page)) }
  const menu = { name: 'menu', rect: await rectOf(nearbyHeader(page).locator(focusMarkSelector(FocusMark.Menu))) }

  return [
    ...problemsInside([house, age, view, search, menu], header),
    ...problemsOfOverlap(house, [age, view, search, menu]),
    ...problemsOfOverlap(age, [view, search, menu]),
    ...nearbyLineProblems(layout, house, age, view, search, menu),
  ]
}

export function layoutAtTextSize(percent: number): HeaderLayout {
  const widestOneLinePercent = 103

  return percent <= widestOneLinePercent ? HeaderLayout.OneLine : HeaderLayout.TwoLines
}

function stopLineProblems(
  layout: HeaderLayout,
  header: NamedRect,
  back: NamedRect,
  title: NamedRect,
  star: NamedRect,
  search: NamedRect,
  menu: NamedRect,
): string[] {
  switch (layout) {
    case HeaderLayout.OneLine:
      return [
        ...problemsOfSharedRows([
          [back, title],
          [title, star],
        ]),
        ...problemsOfOrderOnOneRow([star, search, menu]),
        ...problemsOfOrder([back, title, star, search, menu]),
      ]
    case HeaderLayout.TwoLines:
      return [
        ...problemsOfSharedRows([[back, title]]),
        ...problemsOfOrder([back, title]),
        ...problemsOfOrderOnOneRow([star, search, menu]),
        ...belowTheFirstLine([star, search, menu], Math.max(back.rect.bottom, title.rect.bottom)),
        ...inTheRightHalf([star], header),
      ]
    default:
      return never(layout)
  }
}

export async function stopHeaderProblems(page: Page, layout: HeaderLayout): Promise<string[]> {
  const header = { name: 'stop header', rect: await rectOf(stopHeader(page)) }
  const back = { name: 'back', rect: await rectOf(stopHeader(page).getByRole('button', { name: t('board.back') })) }
  const title = { name: 'title block', rect: await rectOf(stopHeader(page).locator('div.stop-title')) }
  const search = {
    name: 'stop search',
    rect: await rectOf(stopHeader(page).getByRole('button', { name: t('search.placeholder'), exact: true })),
  }
  const menu = { name: 'menu', rect: await rectOf(stopHeader(page).locator(focusMarkSelector(FocusMark.Menu))) }
  const star = { name: 'favourite', rect: await rectOf(stopHeader(page).locator('button.favourite-toggle')) }

  return [
    ...problemsInside([back, title, star, search, menu], header),
    ...stopLineProblems(layout, header, back, title, star, search, menu),
    ...problemsOfOverlap(back, [title, star, search, menu]),
    ...problemsOfOverlap(title, [star, search, menu]),
    ...problemsOfOverlap(star, [search, menu]),
    ...problemsOfOverlap(search, [menu]),
  ]
}

export function searchHeader(page: Page): Locator {
  return page.locator('header.board-header.search-header')
}

export async function searchHeaderProblems(page: Page): Promise<string[]> {
  const header = { name: 'search header', rect: await rectOf(searchHeader(page)) }
  const back = { name: 'back', rect: await rectOf(searchHeader(page).getByRole('button', { name: t('board.back') })) }
  const field = {
    name: 'search field',
    rect: await rectOf(searchHeader(page).getByRole('searchbox', { name: t('search.placeholder') })),
  }
  const menu = { name: 'menu', rect: await rectOf(searchHeader(page).locator(focusMarkSelector(FocusMark.Menu))) }

  return [
    ...problemsInside([back, field, menu], header),
    ...problemsOfOrderOnOneRow([back, field, menu]),
    ...problemsOfOverlap(field, [back, menu]),
  ]
}

export function stopRefresh(page: Page): Locator {
  return stopHeader(page).locator('button.stop-refresh')
}

export interface StopRing {
  ownOutline: string
  ringOutline: string
  ringOnTheBlock: boolean
}

export async function stopRingOf(refresh: Locator): Promise<StopRing> {
  return refresh.evaluate((element) => {
    const ring = getComputedStyle(element, '::before')
    const block = element.closest('.stop-title')
    const containing = element instanceof HTMLElement ? element.offsetParent : null
    if (!(block instanceof HTMLElement) || !(containing instanceof HTMLElement)) {
      return {
        ownOutline: getComputedStyle(element).outlineStyle,
        ringOutline: ring.outlineStyle,
        ringOnTheBlock: false,
      }
    }

    const outer = containing.getBoundingClientRect()
    const left = outer.left + containing.clientLeft + parseFloat(ring.left)
    const top = outer.top + containing.clientTop + parseFloat(ring.top)
    const blockRect = block.getBoundingClientRect()
    const near = (first: number, second: number) => Math.abs(first - second) <= 1

    return {
      ownOutline: getComputedStyle(element).outlineStyle,
      ringOutline: parseFloat(ring.outlineWidth) > 0 ? ring.outlineStyle : 'none',
      ringOnTheBlock:
        near(left, blockRect.left) &&
        near(top, blockRect.top) &&
        near(left + parseFloat(ring.width), blockRect.right) &&
        near(top + parseFloat(ring.height), blockRect.bottom),
    }
  })
}
