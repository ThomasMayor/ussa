import { never } from '@nearby-departures/core'
import { useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { ScanIcon } from '../ui/icons.tsx'
import { scanFailureNoteOf } from './activation-copy.ts'
import { FocusedNote } from './activation-note.tsx'
import { ScanEnd, type ScanFailure, type ScanOutcome } from './scan-outcome.ts'
import { useScan } from './scan-overlay.tsx'

export function ScanChoice({ onStart, onToken }: { onStart: () => void; onToken: (token: string) => void }) {
  const scan = useScan()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [failure, setFailure] = useState<ScanFailure | undefined>(undefined)

  if (scan === undefined && failure === undefined) {
    return null
  }

  const onOutcome = (outcome: ScanOutcome) => {
    buttonRef.current?.focus()

    switch (outcome.end) {
      case ScanEnd.Read:
        onToken(outcome.token)
        return
      case ScanEnd.Cancelled:
        return
      case ScanEnd.CameraRefused:
      case ScanEnd.NotLoaded:
        setFailure(outcome)
        return
      default:
        return never(outcome)
    }
  }

  return (
    <div className="activation-scan">
      {scan === undefined ? null : (
        <>
          <p className="activation-or" aria-hidden="true">
            {t('activation.or')}
          </p>
          <button
            type="button"
            className="state-action activation-scan-start"
            ref={buttonRef}
            onClick={() => {
              setFailure(undefined)
              onStart()
              scan(onOutcome)
            }}
          >
            <ScanIcon size={24} />
            <span>{t('activation.scan')}</span>
          </button>
        </>
      )}
      {failure === undefined ? null : <FocusedNote {...scanFailureNoteOf(failure)} />}
      {scan === undefined ? null : <p className="activation-hint">{t('activation.scan.privacy')}</p>}
    </div>
  )
}
