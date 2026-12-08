import { ActivationTextOutcome, never, readActivationText } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { useId, useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { ChevronIcon } from '../ui/icons.tsx'
import { useAccess } from './access-context.ts'
import { textRefusalOf } from './activation-copy.ts'
import { AlertNote, NoteLook } from './activation-note.tsx'
import { ScanChoice } from './scan-choice.tsx'

export interface ActivationFieldProps {
  label: string
  action: string
  onToken: (token: string) => void
  refusalOf?: (refusal: string) => string
  outcomeNote?: ComponentChildren
}

interface TextRefusal {
  text: string
  turn: number
}

function CopyHelp({ action }: { action: string }) {
  const stepsId = useId()
  const [open, setOpen] = useState(false)

  return (
    <div className="activation-help">
      <button
        type="button"
        className="activation-help-toggle"
        aria-expanded={open}
        aria-controls={stepsId}
        onClick={() => {
          setOpen(!open)
        }}
      >
        <span>{t('activation.help.title')}</span>
        <ChevronIcon up={open} size={18} />
      </button>
      <ol className="activation-help-steps" id={stepsId} hidden={!open}>
        <li>{t('activation.help.copy')}</li>
        <li>{t('activation.help.paste', { app: t('app.name') })}</li>
        <li>{t('activation.help.confirm', { action })}</li>
      </ol>
    </div>
  )
}

export function ActivationField({
  label,
  action,
  onToken,
  refusalOf = (refusal) => refusal,
  outcomeNote = null,
}: ActivationFieldProps) {
  const fieldId = useId()
  const hintId = useId()
  const noteId = useId()
  const fieldRef = useRef<HTMLInputElement>(null)
  const [refusal, setRefusal] = useState<TextRefusal | undefined>(undefined)
  const [usedAgain, setUsedAgain] = useState(false)

  const accept = (token: string) => {
    if (fieldRef.current !== null) {
      fieldRef.current.value = ''
    }

    setRefusal(undefined)
    onToken(token)
  }

  const confirm = () => {
    const field = fieldRef.current
    if (field === null) {
      return
    }

    const read = readActivationText(field.value, window.location.origin)
    switch (read.outcome) {
      case ActivationTextOutcome.Link:
      case ActivationTextOutcome.Token:
        accept(read.token)
        return
      case ActivationTextOutcome.OtherSite:
      case ActivationTextOutcome.NotHttps:
      case ActivationTextOutcome.SeveralLinks:
      case ActivationTextOutcome.NoToken:
      case ActivationTextOutcome.NotAToken: {
        const text = refusalOf(textRefusalOf(field.value, read))
        setUsedAgain(true)
        setRefusal((previous) => ({ text, turn: (previous?.turn ?? 0) + 1 }))
        return
      }
      default:
        return never(read)
    }
  }

  const shownOutcome = usedAgain ? null : outcomeNote

  return (
    <>
      <div className="activation-form">
        <label className="activation-label" htmlFor={fieldId}>
          {label}
        </label>
        <input
          ref={fieldRef}
          id={fieldId}
          className="activation-field"
          type="text"
          aria-describedby={refusal === undefined ? hintId : `${noteId} ${hintId}`}
          aria-invalid={refusal !== undefined}
          autocomplete="off"
          autocorrect="off"
          autocapitalize="none"
          spellcheck={false}
          enterkeyhint="go"
          onInput={() => {
            setUsedAgain(true)
            setRefusal(undefined)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              confirm()
            }
          }}
        />
        <button type="button" className="state-action state-action-primary activation-confirm" onClick={confirm}>
          {action}
        </button>
        {refusal === undefined ? (
          shownOutcome
        ) : (
          <AlertNote key={refusal.turn} id={noteId} look={NoteLook.NotAccepted} text={refusal.text} />
        )}
        <p className="activation-hint" id={hintId}>
          {t('activation.field.hint')}
        </p>
        <CopyHelp action={action} />
      </div>
      <ScanChoice
        onStart={() => {
          setUsedAgain(true)
          setRefusal(undefined)
        }}
        onToken={accept}
      />
    </>
  )
}

export function FirstActivationField({ onActivate }: { onActivate?: () => void }) {
  const access = useAccess()

  return (
    <ActivationField
      label={t('activation.field.label')}
      action={t('activation.confirm')}
      onToken={(token) => {
        onActivate?.()
        void access.activate(token)
      }}
    />
  )
}
