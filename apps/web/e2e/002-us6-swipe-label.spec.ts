import type { Locator } from '@playwright/test'
import { hideFractionOfRow } from '../src/board/row-swipe.ts'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { holdRow, signedPixels, SwipeDirection } from './gestures.ts'
import { byLineRowsOfLine, rowOffsetOf, rowWidthOf, swipeUnderlay } from './hide-lines.ts'
import { applyTextSize } from './text-size.ts'

const textSizes = [100, 130, 200]
const directions = [SwipeDirection.Left, SwipeDirection.Right]
const edgeTolerancePixels = 0.5

interface LabelPlace {
  uncoveredLeft: number
  uncoveredRight: number
  labelLeft: number
  labelRight: number
  iconLeft: number
  iconRight: number
  textCut: boolean
}

async function labelPlaceOf(row: Locator): Promise<LabelPlace> {
  return row.evaluate((item) => {
    const box = item.getBoundingClientRect()
    const moved = item.querySelector(':scope > .way-out-row')?.getBoundingClientRect()
    const label = item.querySelector(':scope > .swipe-underlay .swipe-label')
    const icon = label?.querySelector('svg')?.getBoundingClientRect()
    const labelBox = label?.getBoundingClientRect()
    const text = label?.querySelector(':scope > span')
    if (moved === undefined || labelBox === undefined || icon === undefined || !(text instanceof HTMLElement)) {
      throw new Error('The swiped row shows no label')
    }

    return {
      uncoveredLeft: moved.left > box.left ? box.left : moved.right,
      uncoveredRight: moved.left > box.left ? moved.left : box.right,
      labelLeft: labelBox.left,
      labelRight: labelBox.right,
      iconLeft: icon.left,
      iconRight: icon.right,
      textCut: text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight,
    }
  })
}

function problemsOf(place: LabelPlace): string[] {
  const inside = (left: number, right: number) =>
    left >= place.uncoveredLeft - edgeTolerancePixels && right <= place.uncoveredRight + edgeTolerancePixels

  return [
    inside(place.labelLeft, place.labelRight) ? [] : ['label covered by the row'],
    inside(place.iconLeft, place.iconRight) ? [] : ['icon covered by the row'],
    place.textCut ? ['label text cut'] : [],
  ].flat()
}

test.describe('002 US6 the swipe label at the point (design rule 1, FR-022)', () => {
  for (const percent of textSizes) {
    test(`at ${String(percent)} %, « relâcher pour masquer la ligne 14 » and the eye-off icon are whole in the part the row uncovers, in both directions`, async ({
      page,
    }) => {
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
      await applyTextSize(page, percent)
      const swiped = byLineRowsOfLine(page, '14').first()
      const atThePoint = Math.ceil((await rowWidthOf(swiped)) * hideFractionOfRow)

      const found = []
      for (const direction of directions) {
        const dx = signedPixels(direction, atThePoint)
        const held = await holdRow(page, swiped, dx)
        await held.moveBy(dx)
        await expect(swipeUnderlay(swiped)).toHaveText(t('board.swipe.release', { line: '14' }))
        await expect.poll(() => rowOffsetOf(swiped)).toBe(dx)
        found.push({ direction, problems: problemsOf(await labelPlaceOf(swiped)) })
        await held.moveBy(0)
        await held.lift()
        await expect(swipeUnderlay(swiped)).toHaveCount(0)
      }

      expect(found).toEqual(directions.map((direction) => ({ direction, problems: [] })))
      await expect(byLineRowsOfLine(page, '14')).toHaveCount(2)
    })
  }
})
