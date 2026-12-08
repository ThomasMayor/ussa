import type { HiddenLine } from '@nearby-departures/core'
import { announce } from '../i18n/announce.ts'
import { conjunctionText } from '../i18n/list.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { StateIcon, type StateMessage, StateTone } from './state-copy.ts'

function codesOf(lines: readonly HiddenLine[]): string {
  return conjunctionText(lines.map(({ lineCode }) => lineCode))
}

export function hiddenLinesNotice(lines: readonly HiddenLine[]): string | undefined {
  const [first, second] = lines

  if (first === undefined) {
    return undefined
  }

  if (second === undefined) {
    return t('board.lineHidden', { line: first.lineCode })
  }

  return lines.length === 2
    ? t('board.linesHidden', { lines: codesOf(lines) })
    : t('board.linesHiddenCount', { n: numberText(lines.length) })
}

function allLinesHiddenTextOf(lines: readonly HiddenLine[]): string {
  const [first, second] = lines

  if (first !== undefined && second === undefined) {
    return t('state.allLinesHidden.text.one', { line: first.lineCode })
  }

  return lines.length === 2
    ? t('state.allLinesHidden.text.two', { lines: codesOf(lines) })
    : t('state.allLinesHidden.text.many', { n: numberText(lines.length) })
}

export function allLinesHiddenMessage(lines: readonly HiddenLine[]): StateMessage {
  return {
    title: t('state.allLinesHidden.title'),
    text: allLinesHiddenTextOf(lines),
    icon: StateIcon.Warn,
    tone: StateTone.Sand,
  }
}

export function lineHiddenAnnouncement(line: HiddenLine): string {
  return announce(t('announce.lineHidden', { line: line.lineCode }))
}

export function linesShownAnnouncement(lines: readonly HiddenLine[]): string {
  const [first, second] = lines

  if (first !== undefined && second === undefined) {
    return announce(t('announce.lineShown', { line: first.lineCode }))
  }

  return announce(t('announce.linesShown', { n: numberText(lines.length) }))
}

export function lineHideRefusal(line: HiddenLine): string {
  return t('refused.message', { what: t('refused.lineHide', { line: line.lineCode }) })
}

function linesShowRefusedOf(lines: readonly HiddenLine[]): string {
  const [first, second] = lines

  if (first !== undefined && second === undefined) {
    return t('refused.lineShow', { line: first.lineCode })
  }

  return lines.length === 2
    ? t('refused.linesShow', { lines: codesOf(lines) })
    : t('refused.linesShowCount', { n: numberText(lines.length) })
}

export function linesShowRefusal(lines: readonly HiddenLine[]): string {
  return t('refused.message', { what: linesShowRefusedOf(lines) })
}
