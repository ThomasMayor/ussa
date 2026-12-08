import { useLayoutEffect, useRef } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'
import { PinAddIcon, PinIcon } from '../ui/icons.tsx'

export interface PlaceBandProps {
  name: string
  onBackToPosition: () => void
  onSave?: (() => void) | undefined
  saving?: boolean
}

export function PlaceBand({ name, onBackToPosition, onSave, saving = false }: PlaceBandProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const offersSaving = onSave !== undefined
  const offeredSavingRef = useRef(offersSaving)

  useLayoutEffect(() => {
    const leftWithTheSaveControl = offeredSavingRef.current && !offersSaving
    offeredSavingRef.current = offersSaving
    const active = document.activeElement

    if (leftWithTheSaveControl && (active === null || active === document.body)) {
      headingRef.current?.focus()
    }
  }, [offersSaving])

  return (
    <div className="place-band" {...componentMarkOf(ComponentMark.PlaceBand)}>
      <PinIcon size={22} />
      <div className="place-band-text">
        <h1 className="place-band-name" tabIndex={-1} ref={headingRef} {...focusMarkOf(FocusMark.PlaceName)}>
          <span className="visually-hidden">{t('place.label')}</span>
          {name}
        </h1>
        <p className="place-band-around">
          {t('place.around')} <strong>{t('place.notYou')}</strong>
        </p>
      </div>
      {onSave === undefined ? null : (
        <button
          type="button"
          className="place-band-save"
          aria-label={t('place.save')}
          aria-busy={saving}
          onClick={onSave}
        >
          <PinAddIcon size={24} />
        </button>
      )}
      <button type="button" className="place-band-back" onClick={onBackToPosition}>
        {t('place.backToPosition')}
      </button>
    </div>
  )
}
