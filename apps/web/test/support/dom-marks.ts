import { type FocusMark, focusMarkOf } from '../../src/ui/dom-marks.ts'

export function focusMarkMarkup(mark: FocusMark): string {
  return Object.entries(focusMarkOf(mark))
    .map(([name, value]) => `${name}="${value}"`)
    .join(' ')
}
