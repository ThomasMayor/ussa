import type { Locator } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { departureCells, rowTo } from './row-layout.ts'

test.describe('US5 can I make it', () => {
  test('AS-5.1 marks the departures leaving before the rider can walk there, and says so', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)

    const champel = rowTo(page, '3', 'Crêts-de-Champel')
    await expect(departureCells(champel).locator('time')).toHaveText(['1′', '7′', '12′'])
    await expect(champel.locator('.walk-gate')).toHaveText(t('age.minutes', { n: 4 }))
    await expect(champel.locator('.walk-gate')).toHaveAttribute('aria-hidden', 'true')

    const tooLate = departureCells(champel).first()
    const reachable = departureCells(champel).nth(1)
    await expect(tooLate).toHaveClass(/departure-token-too-late/)
    await expect(reachable).not.toHaveClass(/departure-token-too-late/)
    await expect(tooLate.locator('.visually-hidden')).toContainText(t('departure.tooLate'))
    await expect(reachable.locator('.visually-hidden')).not.toContainText(t('departure.tooLate'))

    const order = await champel
      .locator('.way-out-times > .time-group')
      .evaluateAll((groups) => groups.map((group) => [...group.children].map((cell) => cell.classList.item(0) ?? '')))
    expect(order).toEqual([['departure-token'], ['walk-gate', 'departure-token'], ['departure-token']])
  })

  test('AS-5.1 keeps a too-late real-time time apart from the timetabled cue, by size and not by grey', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)

    const champel = departureCells(rowTo(page, '3', 'Crêts-de-Champel'))
    const tooLateTime = champel.first().locator('time')
    const reachableTime = champel.nth(1).locator('time')
    const sizeOf = (time: Locator) => time.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
    expect(await sizeOf(tooLateTime)).toBeLessThan(await sizeOf(reachableTime))
    const colourOf = (time: Locator) => time.evaluate((element) => getComputedStyle(element).color)
    const greyColour = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--grey)'
      document.body.append(probe)
      const colour = getComputedStyle(probe).color
      probe.remove()

      return colour
    })
    expect(await colourOf(tooLateTime)).not.toBe(greyColour)
    await expect(champel.first().locator('.live-mark')).toHaveCount(1)
  })

  test('AS-5.1 shows no separator in a row where only a cancelled departure leaves before the walk', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)

    const bernex = rowTo(page, '14', 'Bernex-Vailly')
    await expect(departureCells(bernex).first()).toHaveClass(/departure-token-cancelled/)
    await expect(bernex.locator('.walk-gate')).toHaveCount(0)
    await expect(bernex.locator('.departure-token-too-late')).toHaveCount(0)
  })
})
