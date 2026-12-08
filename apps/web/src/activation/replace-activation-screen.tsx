import { never } from '@nearby-departures/core'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { screenArrivalElement } from '../app/return-target.ts'
import type { ArrivalKind, ReturnTarget } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { StateIcon, type StateMessage, StateTone } from '../states/state-copy.ts'
import { StateCard } from '../states/state-message.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'
import { ScreenHeader } from '../ui/screen-header.tsx'
import { useAccess } from './access-context.ts'
import { keptAfter, replaceNoteOf } from './activation-copy.ts'
import { ActivationField } from './activation-field.tsx'
import { FocusedNote } from './activation-note.tsx'
import { type ReplaceFlow, ReplaceState, useReplaceActivation } from './replace-activation.ts'

export interface ReplaceActivationScreenProps {
  onBack: () => void
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
}

function keptActivationMessage(): StateMessage {
  return {
    icon: StateIcon.Key,
    tone: StateTone.Quiet,
    title: t('replace.card.title'),
    text: t('replace.card.text'),
  }
}

function ReplaceBody({ flow, onBack }: { flow: ReplaceFlow; onBack: () => void }) {
  const { progress, start, cancel } = flow
  const note = replaceNoteOf(progress)
  const shownNote = note === undefined ? null : <FocusedNote look={note.look} text={note.text} />

  switch (progress.state) {
    case ReplaceState.Editing:
    case ReplaceState.Cancelled:
      return (
        <StateCard message={keptActivationMessage()} titledByHeader>
          <ActivationField
            label={t('replace.field.label')}
            action={t('replace.confirm')}
            onToken={start}
            refusalOf={keptAfter}
            outcomeNote={shownNote}
          />
        </StateCard>
      )
    case ReplaceState.Checking:
      return (
        <StateCard message={keptActivationMessage()} titledByHeader>
          {shownNote}
          <button type="button" className="state-action" onClick={cancel}>
            {t('replace.cancel')}
          </button>
        </StateCard>
      )
    case ReplaceState.Replaced:
      return (
        <section className="state-message">
          {shownNote}
          <button type="button" className="state-action state-action-primary" onClick={onBack}>
            {t('replace.backToSettings')}
          </button>
        </section>
      )
    default:
      return never(progress)
  }
}

export function ReplaceActivationScreen({ onBack, arrival, returnTo }: ReplaceActivationScreenProps) {
  const main = useRef<HTMLElement>(null)
  const arrivedWith = useRef({ arrival, returnTo })
  const flow = useReplaceActivation(useAccess())

  useLayoutEffect(() => {
    if (main.current !== null) {
      screenArrivalElement(main.current, arrivedWith.current.arrival, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  return (
    <main className="board" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      <ScreenHeader title={t('settings.activation.replace')} onBack={onBack} />
      <ReplaceBody flow={flow} onBack={onBack} />
    </main>
  )
}
