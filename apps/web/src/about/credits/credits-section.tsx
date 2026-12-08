import { useId, useState } from 'preact/hooks'
import { t } from '../../i18n/t.ts'
import { ChevronIcon } from '../../ui/icons.tsx'
import { Credit } from '../credit.tsx'
import agplText from './agpl-3.0.txt?raw'
import { type CreditedPackage, licenceGroupsOf, licenceTextTitle } from './licence-groups.ts'
import inventory from './licence-inventory.json'
import oflText from './ofl-1.1.txt?raw'
import { fontCredit, fontTerm, shippedFonts } from './shipped-fonts.ts'

interface LicenceTextProps {
  title: string
  text: string
}

function LicenceText({ title, text }: LicenceTextProps) {
  const bodyId = useId()
  const [open, setOpen] = useState(false)

  return (
    <div className="about-licence">
      <button
        type="button"
        className="help-chapter-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOpen(!open)
        }}
      >
        <span className="help-chapter-name">{title}</span>
        <ChevronIcon up={open} size={20} />
      </button>
      <div id={bodyId} hidden={!open}>
        {open ? (
          <pre className="about-licence-text" role="region" tabIndex={0} aria-label={title}>
            {text}
          </pre>
        ) : null}
      </div>
    </div>
  )
}

function CreditedPackageLine({ name, version, holders }: CreditedPackage) {
  return (
    <li>
      <span className="about-library-name">
        {version === undefined ? name : t('credits.package', { name, version })}
      </span>
      {(holders.length === 0 ? [t('credits.contributors')] : holders).map((holder) => (
        <span key={holder} className="about-library-copyright">
          {holder}
        </span>
      ))}
    </li>
  )
}

interface CreditedPackagesProps {
  title: string
  note?: string
  packages: readonly CreditedPackage[]
}

function CreditedPackages({ title, note, packages }: CreditedPackagesProps) {
  return (
    <>
      <h3 className="about-credits-title">{title}</h3>
      {note === undefined ? null : <p className="about-text">{note}</p>}
      {licenceGroupsOf(packages).map((group) => (
        <div key={group.text} className="about-licence-group">
          <dl className="about-credits">
            <Credit term={t('credits.licence', { licence: group.licence })}>
              <ul className="about-libraries">
                {group.packages.map((credited) => (
                  <CreditedPackageLine key={`${credited.name} ${credited.holders.join(' ')}`} {...credited} />
                ))}
              </ul>
            </Credit>
          </dl>
          <LicenceText title={licenceTextTitle(group)} text={inventory.texts[group.text] ?? ''} />
        </div>
      ))}
    </>
  )
}

export function CreditsSection() {
  return (
    <>
      <h3 className="about-credits-title">{t('credits.app.title')}</h3>
      <p className="about-text">{t('about.credits.app')}</p>
      <p className="about-text">{t('about.licence')}</p>
      <LicenceText title={t('credits.text.agpl')} text={agplText} />
      <CreditedPackages
        title={t('credits.phone.title')}
        note={t('credits.phone.versions')}
        packages={inventory.phone}
      />
      <CreditedPackages title={t('credits.server.title')} packages={inventory.server} />
      <h3 className="about-credits-title">{t('credits.fonts.title')}</h3>
      <dl className="about-credits">
        {shippedFonts.map((font) => (
          <Credit key={font} term={fontTerm(font)}>
            {fontCredit(font)}
          </Credit>
        ))}
      </dl>
      <LicenceText title={t('credits.text.ofl')} text={oflText} />
      <h3 className="about-credits-title">{t('credits.data.title')}</h3>
      <dl className="about-credits">
        <Credit term={t('about.credits.data.term')}>{t('credits.data.transport')}</Credit>
        <Credit term={t('about.credits.map.term')}>
          {t('about.credits.map', { attribution: t('map.attribution') })}
        </Credit>
        <Credit term={t('credits.data.colours.term')}>{t('credits.data.colours')}</Credit>
      </dl>
    </>
  )
}
