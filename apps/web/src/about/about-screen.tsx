import { useId, useLayoutEffect, useRef } from 'preact/hooks'
import { screenArrivalElement } from '../app/return-target.ts'
import type { ArrivalKind, ReturnTarget } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { ExternalLink } from '../ui/external-link.tsx'
import { ScreenHeader } from '../ui/screen-header.tsx'
import { appVersion } from './app-version.ts'
import { BrandIcon } from './brand-icon.tsx'
import { Credit } from './credit.tsx'
import { CreditsDisclosure, type CreditsDisclosureProps } from './credits-disclosure.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'

export const githubUrl = 'https://github.com/ThomasMayor'
export const linkedinUrl = 'https://www.linkedin.com/in/thomasmayor/'

export interface AboutScreenProps extends CreditsDisclosureProps {
  onBack: () => void
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
}

export function AboutScreen({ onBack, arrival, returnTo, loadCredits }: AboutScreenProps) {
  const main = useRef<HTMLElement>(null)
  const arrivedWith = useRef({ arrival, returnTo })
  const legalHeadingId = useId()
  const app = t('app.name')

  useLayoutEffect(() => {
    if (main.current !== null) {
      screenArrivalElement(main.current, arrivedWith.current.arrival, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  return (
    <main className="about-screen" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      <ScreenHeader title={t('about.title')} onBack={onBack} />
      <div className="about-body">
        <div className="about-lockup">
          <BrandIcon />
          <div className="about-lockup-text">
            <p className="about-name">{app}</p>
            <p className="about-signature">{t('app.signature')}</p>
          </div>
        </div>
        <p className="about-version">{t('about.version', { version: appVersion })}</p>
        <div className="about-name-block">
          <p className="about-name-origin">{t('about.name.origin', { app })}</p>
        </div>
        <p className="about-text">{t('about.lead', { app })}</p>
        <p className="about-text">{t('about.author')}</p>
        <p className="about-text">{t('about.data', { attribution: t('attribution') })}</p>
        <p className="about-text">{t('about.independent', { app })}</p>
        <p className="about-text">{t('about.privacy')}</p>
        <div className="about-links">
          <ExternalLink href={githubUrl} label={t('about.link.github')} />
          <ExternalLink href={linkedinUrl} label={t('about.link.linkedin')} />
        </div>
        <section className="settings-section" aria-labelledby={legalHeadingId}>
          <div className="settings-section-head">
            <h2 className="settings-section-title" id={legalHeadingId}>
              {t('about.legal.title')}
            </h2>
          </div>
          <dl className="about-credits">
            <Credit term={t('about.credits.app.term')}>{t('about.credits.app')}</Credit>
            <Credit term={t('about.licence.term')}>
              {t('about.licence')} {t('about.licence.where', { credits: t('about.credits.title') })}
            </Credit>
            <Credit term={t('about.identity.term')}>{t('about.identity', { app })}</Credit>
            <Credit term={t('about.credits.data.term')}>{t('about.credits.data')}</Credit>
            <Credit term={t('about.credits.map.term')}>
              {t('about.credits.map', { attribution: t('map.attribution') })}
            </Credit>
          </dl>
        </section>
        <CreditsDisclosure {...(loadCredits === undefined ? {} : { loadCredits })} />
      </div>
    </main>
  )
}
