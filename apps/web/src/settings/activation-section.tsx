import { useId } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { FocusMark, focusMarkOf } from '../ui/dom-marks.ts'
import { ForwardIcon } from '../ui/icons.tsx'

export function ActivationSection({ onReplace }: { onReplace: () => void }) {
  const headingId = useId()

  return (
    <section className="settings-section" aria-labelledby={headingId}>
      <div className="settings-section-head">
        <h2 className="settings-section-title" id={headingId}>
          {t('settings.activation.title')}
        </h2>
      </div>
      <p className="settings-hint">{t('settings.activation.hint')}</p>
      <button type="button" className="settings-row" {...focusMarkOf(FocusMark.ReplaceActivation)} onClick={onReplace}>
        <span className="settings-row-label">{t('settings.activation.replace')}</span>
        <ForwardIcon size={20} />
      </button>
    </section>
  )
}
