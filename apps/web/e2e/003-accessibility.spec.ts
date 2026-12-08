import { t } from '../src/i18n/t.ts'
import { expect, test } from './api-fixtures.ts'
import { expectNoViolations } from './axe.ts'
import { openScreen003, screenName003, screens003 } from './large-text-screens-003.ts'
import { expectTheMapDrawn, mapControl, mapPanel, mapTestTimeoutMilliseconds, openTheBoardWithTheMap } from './map.ts'
import { aimAway, chooseTheAimedPoint } from './place.ts'

const tabStopsOfTheBoard = 40
const wholeBoardAuditTimeoutMilliseconds = 2 * mapTestTimeoutMilliseconds

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('003 accessibility of the new screens (FR-020, constitution IX, axe in both themes)', () => {
  test.describe.configure({ timeout: wholeBoardAuditTimeoutMilliseconds })

  for (const screen of screens003) {
    test(screenName003(screen), async ({ page }) => {
      await openScreen003(page, screen)

      await expectNoViolations(page)
    })
  }
})

test.describe('003 the map is not offered to screen readers nor to the keyboard (FR-021, design evaluation rule 43)', () => {
  test('nothing of the map is in the accessibility tree: no control, no marker, no text', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await expect(page.locator('[data-map-marker="platform"]').first()).toBeVisible()
    const buttons = await page.getByRole('button').count()

    await expect(mapPanel(page).getByRole('button')).toHaveCount(0)
    await expect(mapPanel(page).getByRole('region')).toHaveCount(0)
    await expect(mapPanel(page).getByRole('link')).toHaveCount(0)
    await expect(page.getByRole('button', { includeHidden: true })).not.toHaveCount(buttons)
    expect(await page.locator('main').ariaSnapshot()).not.toMatch(/OpenStreetMap|carte/i)
    await expect(mapControl(page)).toHaveAttribute('aria-hidden', 'true')
  })

  test('around a place the band and « Ma position » are offered to everyone, the pill and the reticle to no screen reader', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await aimAway(page)
    await expect(page.getByRole('button', { name: t('map.here') })).toHaveCount(0)
    await expect(mapPanel(page).getByRole('button')).toHaveCount(0)

    await chooseTheAimedPoint(page)

    await expect(page.getByRole('heading', { level: 1, name: /^Lieu\s?: / })).toBeVisible()
    await expect(page.getByRole('button', { name: t('place.backToPosition'), exact: true })).toBeVisible()
    expect(await page.locator('main').ariaSnapshot()).toMatch(/pas de vous/)
    const reached: string[] = []

    for (let press = 0; press < tabStopsOfTheBoard && !reached.includes(t('place.backToPosition')); press += 1) {
      await page.keyboard.press('Tab')
      reached.push(await page.evaluate(() => document.activeElement?.textContent ?? ''))
    }

    expect(reached).toContain(t('place.backToPosition'))
  })

  test('the Tab key never stops on the map, on its controls or on the map control', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await expectTheMapDrawn(page)
    const stopsInTheMap: string[] = []

    for (let press = 0; press < tabStopsOfTheBoard; press += 1) {
      await page.keyboard.press('Tab')
      const inTheMap = await page.evaluate(() => {
        const hidden = document.activeElement?.closest('[aria-hidden="true"]') ?? null

        return hidden === null ? '' : hidden.className
      })

      if (inTheMap !== '') {
        stopsInTheMap.push(inTheMap)
      }
    }

    expect(stopsInTheMap).toEqual([])
  })

  test('a tap on the map control leaves the focus where it was, and says nothing', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: false })
    const search = page.locator('[data-focus="header-search"]')
    await search.focus()

    await mapControl(page).tap()
    await expectTheMapDrawn(page)

    await expect(search).toBeFocused()
  })
})
