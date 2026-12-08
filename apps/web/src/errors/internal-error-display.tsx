import { never } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { type StateAction, StateCard } from '../states/state-message.tsx'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkSelector } from '../ui/dom-marks.ts'
import { internalErrorMessage } from './internal-error-message.ts'
import { type FailedDrawing, WayForward, waysForwardOf } from './internal-failure.ts'

export interface InternalErrorDisplayProps extends FailedDrawing {
  header: ComponentChildren
  covered: boolean
  onWay: (way: WayForward) => void
}

function wayLabel(way: WayForward): string {
  switch (way) {
    case WayForward.TryAgain:
      return t('state.action.retry')
    case WayForward.HomePage:
      return t('start.title')
    case WayForward.Reload:
      return t('state.action.reload')
    default:
      return never(way)
  }
}

export function InternalErrorDisplay({ header, covered, onWay, ...failed }: InternalErrorDisplayProps) {
  const { failure, triedAgain } = failed
  const main = useRef<HTMLElement>(null)
  const coveredAtFirst = useRef(covered)
  const actions = waysForwardOf(failed).map<StateAction>((way, at) => ({
    label: wayLabel(way),
    primary: at === 0,
    onClick: () => {
      onWay(way)
    },
  }))

  useLayoutEffect(() => {
    if (!coveredAtFirst.current) {
      main.current?.querySelector<HTMLElement>(focusMarkSelector(FocusMark.Title))?.focus()
    }
  }, [])

  return (
    <main className="board" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      {header}
      <StateCard message={internalErrorMessage(failure, triedAgain)} actions={actions} />
    </main>
  )
}
