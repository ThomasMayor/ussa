import { t } from '../i18n/t.ts'

export function ScanOpening() {
  return (
    <p className="scan-opening">
      <span className="activation-ring" aria-hidden="true" />
      <span>{t('scan.opening')}</span>
    </p>
  )
}
