import { never } from '@nearby-departures/core'
import { t } from '../../i18n/t.ts'

export enum ShippedFont {
  NearbySans = 'NearbySans',
  NotoSans = 'NotoSans',
}

export const shippedFonts: readonly ShippedFont[] = [ShippedFont.NearbySans, ShippedFont.NotoSans]

export function fontTerm(font: ShippedFont): string {
  switch (font) {
    case ShippedFont.NearbySans:
      return t('credits.font.app.term')
    case ShippedFont.NotoSans:
      return t('credits.font.map.term')
    default:
      return never(font)
  }
}

export function fontCredit(font: ShippedFont): string {
  switch (font) {
    case ShippedFont.NearbySans:
      return t('credits.font.app')
    case ShippedFont.NotoSans:
      return t('credits.font.map')
    default:
      return never(font)
  }
}

export function filesOfFont(font: ShippedFont): string {
  switch (font) {
    case ShippedFont.NearbySans:
      return 'fonts/nearby-sans-semi-condensed-'
    case ShippedFont.NotoSans:
      return 'map-glyphs/Noto Sans '
    default:
      return never(font)
  }
}
