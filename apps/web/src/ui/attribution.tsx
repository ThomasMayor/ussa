import { t } from '../i18n/t.ts'
import { ExternalLink, ExternalLinkLook } from './external-link.tsx'

const dataProviderUrl = 'https://opentransportdata.swiss'

export function Attribution() {
  return (
    <footer className="attribution">
      <ExternalLink href={dataProviderUrl} label={t('attribution')} look={ExternalLinkLook.Inline} />
    </footer>
  )
}
