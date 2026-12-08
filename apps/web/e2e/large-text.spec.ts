import { type KnownTransportMode, never, TransportMode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { modesLabel, modesOfLabel } from '../src/board/mode-label.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { cardTitle, firstCardAction, rows, serveEmptyBoard } from './announcements.ts'
import { cutTextProblems } from './cut-text.ts'
import { Face } from './fonts.ts'
import { backFromSettings, hideModes, openSettings, settingsHeading } from './header.ts'
import { faceName, holdTheTime, largeTextScreens, openNoStopNearby, serveTheFace } from './large-text-screens.ts'
import { mapTestTimeoutMilliseconds } from './map.ts'
import { targetsSmallerThanMinimum } from './targets.ts'
import { applyTextSize } from './text-size.ts'

const textSizes = [85, 102, 103, 104, 115, 125, 130, 200]
const defaultTextSize = 100
const largestTextSize = 200
const visibleBottomLeewayPixels = 1
const faces = [Face.Shipped, Face.Fallback]
const radius = numberText(300)

interface PlaceInView {
  top: number
  bottom: number
  visibleBottom: number
}

async function placeInViewOf(locator: Locator): Promise<PlaceInView> {
  return locator.evaluate((element) => {
    let visibleBottom = document.documentElement.clientHeight
    for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
      if (getComputedStyle(ancestor).overflowY !== 'visible') {
        const box = ancestor.getBoundingClientRect()
        visibleBottom = Math.min(visibleBottom, box.top + ancestor.clientTop + ancestor.clientHeight)
      }
    }

    const { top, bottom } = element.getBoundingClientRect()

    return { top, bottom, visibleBottom }
  })
}

async function expectItsTopInView(locator: Locator): Promise<void> {
  const place = await placeInViewOf(locator)

  expect({ ...place, topInView: place.top < place.visibleBottom }).toEqual({ ...place, topInView: true })
}

async function expectWhollyInView(locator: Locator): Promise<void> {
  const place = await placeInViewOf(locator)
  const whollyInView =
    place.top < place.visibleBottom && place.bottom <= place.visibleBottom + visibleBottomLeewayPixels

  expect({ ...place, whollyInView }).toEqual({ ...place, whollyInView: true })
}

for (const face of faces) {
  test.describe(`Every screen of the redesign from 85 to 200 % under the ${faceName(face)} face (T160, Round 3: header, large text and targets)`, () => {
    test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

    for (const screen of largeTextScreens) {
      test(`${screen.name}: every target at least 48 × 48 px and no cut or sideways text at 85, 102, 103, 104, 115, 125, 130 and 200 %`, async ({
        page,
      }) => {
        const expectTheFace = await serveTheFace(page, face)
        await screen.open(page)
        await expectTheFace()
        await holdTheTime(page)

        const found = []
        for (const percent of textSizes) {
          await applyTextSize(page, percent)
          found.push({
            percent,
            smallTargets: await targetsSmallerThanMinimum(page),
            cutText: await cutTextProblems(page),
          })
        }

        expect(found).toEqual(textSizes.map((percent) => ({ percent, smallTargets: [], cutText: [] })))
      })
    }
  })
}

enum FilteredScreen {
  TrainsHidden = 'TrainsHidden',
  EmptiedByTheFilter = 'EmptiedByTheFilter',
  EmptyBoardWithRareModesHidden = 'EmptyBoardWithRareModesHidden',
  NoStopWithTwoModesHidden = 'NoStopWithTwoModesHidden',
}

enum InView {
  Top = 'Top',
  Whole = 'Whole',
}

const filteredScreens = [
  FilteredScreen.TrainsHidden,
  FilteredScreen.EmptiedByTheFilter,
  FilteredScreen.EmptyBoardWithRareModesHidden,
  FilteredScreen.NoStopWithTwoModesHidden,
]
const rareModes: readonly KnownTransportMode[] = [TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport]
const twoHiddenModes: readonly KnownTransportMode[] = [TransportMode.Boat, TransportMode.CableTransport]

function inViewOf(screen: FilteredScreen): InView {
  switch (screen) {
    case FilteredScreen.TrainsHidden:
      return InView.Top
    case FilteredScreen.EmptiedByTheFilter:
    case FilteredScreen.EmptyBoardWithRareModesHidden:
    case FilteredScreen.NoStopWithTwoModesHidden:
      return InView.Whole
    default:
      return never(screen)
  }
}

async function expectInView(locator: Locator, inView: InView): Promise<void> {
  switch (inView) {
    case InView.Top:
      await expectItsTopInView(locator)
      return
    case InView.Whole:
      await expectWhollyInView(locator)
      return
    default:
      return never(inView)
  }
}

function filteredScreenName(screen: FilteredScreen): string {
  switch (screen) {
    case FilteredScreen.TrainsHidden:
      return 'the top of the first row with trains hidden'
    case FilteredScreen.EmptiedByTheFilter:
      return 'the first action on "Vide à cause du filtre" (hiding trains empties the board)'
    case FilteredScreen.EmptyBoardWithRareModesHidden:
      return `the first action on "Aucun départ dans l'heure, modes masqués"`
    case FilteredScreen.NoStopWithTwoModesHidden:
      return 'the first action on "Aucun arrêt à moins de 300 m" with boats and cable transport hidden'
    default:
      return never(screen)
  }
}

async function openFiltered(page: Page, screen: FilteredScreen): Promise<Locator> {
  switch (screen) {
    case FilteredScreen.TrainsHidden:
      await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
      await openActivated(page)
      await expect(rows(page).first()).toBeVisible()
      await openSettings(page)
      await hideModes(page, [TransportMode.Train])
      await backFromSettings(page)
      await expect(rows(page).first()).toBeVisible()
      return rows(page).first()
    case FilteredScreen.EmptiedByTheFilter:
      await serveNearbyBoard(page, NearbyFixture.CornavinStations)
      await openActivated(page)
      await expect(rows(page).first()).toBeVisible()
      await openSettings(page)
      await hideModes(page, [TransportMode.Train])
      await backFromSettings(page)
      await expect(cardTitle(page)).toHaveText(
        t('state.noStopNearby.titleHidden', { modes: modesLabel([TransportMode.Train]), radius }),
      )
      return firstCardAction(page)
    case FilteredScreen.EmptyBoardWithRareModesHidden:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await serveEmptyBoard(page)
      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(t('state.emptyBoard.title'))
      await openSettings(page)
      await hideModes(page, rareModes)
      await backFromSettings(page)
      await expect(cardTitle(page)).toHaveText(
        t('state.emptyBoard.titleShown', { modes: modesOfLabel([TransportMode.Bus, TransportMode.Tram]) }),
      )
      return firstCardAction(page)
    case FilteredScreen.NoStopWithTwoModesHidden:
      await openNoStopNearby(page)
      await openSettings(page)
      await hideModes(page, twoHiddenModes)
      await backFromSettings(page)
      await expect(cardTitle(page)).toHaveText(
        t('state.noStopNearby.titleHidden', { modes: modesLabel(twoHiddenModes), radius }),
      )
      return firstCardAction(page)
    default:
      return never(screen)
  }
}

for (const face of faces) {
  test.describe(`The board filtered from Paramètres at 200 % under the ${faceName(face)} face (T160, AS-9.7 retargeted by 002: the filter panel and its height cap left the board)`, () => {
    for (const screen of filteredScreens) {
      test(`keeps ${filteredScreenName(screen)} in view`, async ({ page }) => {
        const expectTheFace = await serveTheFace(page, face)
        const firstThing = await openFiltered(page, screen)
        await expectTheFace()
        await applyTextSize(page, largestTextSize)

        await expectInView(firstThing, inViewOf(screen))
      })
    }
  })

  test.describe(`Paramètres at 200 % under the ${faceName(face)} face (AS-9.7 retargeted by 002)`, () => {
    test('shows its heading and every mode toggle, uncut, each reachable by scrolling its body', async ({ page }) => {
      const expectTheFace = await serveTheFace(page, face)
      await openFiltered(page, FilteredScreen.TrainsHidden)
      await openSettings(page)
      await expectTheFace()
      await holdTheTime(page)
      await applyTextSize(page, largestTextSize)

      await expectWhollyInView(settingsHeading(page))
      expect(await cutTextProblems(page)).toEqual([])
      const toggles = page.getByRole('group', { name: t('modes.filter') }).getByRole('button')
      await expect(toggles).toHaveCount(5)
      for (const toggle of await toggles.all()) {
        await toggle.scrollIntoViewIfNeeded()
        await expectWhollyInView(toggle)
      }
    })
  })
}

test.describe('The radius rings of the no-stop card (T161: the rings after the actions at 200 %)', () => {
  test('sit in the card at 100 % and after the actions at 200 %', async ({ page }) => {
    await openNoStopNearby(page)
    const inCard = page.locator('.radius-rings-in-card')
    const afterActions = page.locator('.radius-rings-after-actions')

    await applyTextSize(page, defaultTextSize)
    await expect(inCard).toBeVisible()
    await expect(afterActions).toBeHidden()

    await applyTextSize(page, largestTextSize)
    await expect(inCard).toBeHidden()
    await expect(afterActions).toBeVisible()
  })
})
