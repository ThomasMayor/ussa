import { never } from '@nearby-departures/core'
import { t } from '../i18n/t.ts'
import { StepIcon, StepMark } from '../ui/icons.tsx'
import { LoadingStep } from './state-copy.ts'

const stepsInOrder: readonly LoadingStep[] = [LoadingStep.Position, LoadingStep.Departures]

function stepName(step: LoadingStep): string {
  switch (step) {
    case LoadingStep.Position:
      return t('state.step.position')
    case LoadingStep.Departures:
      return t('state.step.departures')
    default:
      return never(step)
  }
}

function markOf(step: LoadingStep, current: LoadingStep): StepMark {
  const position = stepsInOrder.indexOf(step)
  const currentPosition = stepsInOrder.indexOf(current)

  if (position < currentPosition) {
    return StepMark.Done
  }

  return position === currentPosition ? StepMark.Current : StepMark.Pending
}

function spokenStep(name: string, mark: StepMark): string {
  switch (mark) {
    case StepMark.Done:
      return t('state.step.done', { step: name })
    case StepMark.Current:
      return t('state.step.current', { step: name })
    case StepMark.Pending:
      return t('state.step.pending', { step: name })
    default:
      return never(mark)
  }
}

function stepClass(mark: StepMark): string {
  switch (mark) {
    case StepMark.Done:
      return 'loading-step loading-step-done'
    case StepMark.Current:
      return 'loading-step loading-step-current'
    case StepMark.Pending:
      return 'loading-step loading-step-pending'
    default:
      return never(mark)
  }
}

export function LoadingSteps({ current }: { current: LoadingStep }) {
  return (
    <div className="loading-steps">
      {stepsInOrder.map((step) => {
        const mark = markOf(step, current)
        const name = stepName(step)

        return (
          <span key={step} className={stepClass(mark)}>
            <StepIcon mark={mark} size={16} />
            <span className="loading-step-label" aria-hidden="true">
              {name}
            </span>
            <span className="visually-hidden">{spokenStep(name, mark)}</span>
          </span>
        )
      })}
    </div>
  )
}
