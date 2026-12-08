import type { KnownTransportMode } from '@nearby-departures/core'
import { useId } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { ModeChoices } from '../modes/mode-filter.tsx'
import type { ShownModesChange } from '../modes/shown-modes-change.ts'
import { MessageStrip } from '../ui/message-strip.tsx'

export interface ModesSectionProps {
  shownModes: readonly KnownTransportMode[]
  notKept: boolean
  onChange: (change: ShownModesChange, shownModes: KnownTransportMode[]) => void
}

export function ModesSection({ shownModes, notKept, onChange }: ModesSectionProps) {
  const headingId = useId()

  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h2 className="settings-section-title" id={headingId}>
          {t('modes.filter')}
        </h2>
      </div>
      <p className="settings-hint">{t('settings.modes.hint')}</p>
      <ModeChoices shownModes={shownModes} labelledBy={headingId} onChange={onChange} />
      {notKept ? <MessageStrip text={t('modes.notKept')} /> : null}
    </section>
  )
}
