import { never } from '@nearby-departures/core'
import { t } from '../i18n/t.ts'
import { ExternalIcon } from './icons.tsx'

export enum ExternalLinkLook {
  Card = 'Card',
  Inline = 'Inline',
}

export interface ExternalLinkProps {
  href: string
  label: string
  look?: ExternalLinkLook
}

export function shownAddressOf(href: string): string {
  const url = new URL(href)
  const path = url.pathname.replace(/\/$/, '')

  return `${url.host.replace(/^www\./, '')}${path}`
}

export function ExternalLink({ href, label, look = ExternalLinkLook.Card }: ExternalLinkProps) {
  const address = shownAddressOf(href)
  const outside = t('about.link.outside')
  const leavesTheApp = { href, target: '_blank', rel: 'noopener noreferrer' }

  switch (look) {
    case ExternalLinkLook.Card:
      return (
        <a
          className="external-link"
          {...leavesTheApp}
          aria-label={t('about.link.name', { link: label, address, outside })}
        >
          <span className="external-link-text">
            <span className="external-link-label">{label}</span>{' '}
            <span className="external-link-sub">{t('about.link.sub', { address, outside })}</span>
          </span>
          <ExternalIcon size={20} />
        </a>
      )
    case ExternalLinkLook.Inline:
      return (
        <a {...leavesTheApp} aria-label={t('about.link.inlineName', { link: label, outside })}>
          {label}
        </a>
      )
    default:
      return never(look)
  }
}
