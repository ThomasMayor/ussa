import { accessTokenSchema } from './api-schema.ts'

export enum ActivationTextOutcome {
  Link = 'Link',
  Token = 'Token',
  OtherSite = 'OtherSite',
  NotHttps = 'NotHttps',
  SeveralLinks = 'SeveralLinks',
  NoToken = 'NoToken',
  NotAToken = 'NotAToken',
}

export interface AcceptedActivationText {
  outcome: ActivationTextOutcome.Link | ActivationTextOutcome.Token
  token: string
}

export interface RefusedActivationText {
  outcome: Exclude<ActivationTextOutcome, AcceptedActivationText['outcome']>
}

export type ActivationText = AcceptedActivationText | RefusedActivationText

export const maximumActivationTextLength = 2048

const tokenPrefix = 'token='
const httpsLinks = /(?=(https:\/\/[^\s"'«»“”„‘’‹›()[\]{}<>]*))/gi
const httpAndHttpsLinks = /(?=(https?:\/\/[^\s"'«»“”„‘’‹›()[\]{}<>]*))/gi
const trailingPunctuation = /[.,;:!?)»"']+$/
const httpScheme = /http:\/\//i

export function fragmentTokenText(fragment: string): string | undefined {
  return fragment
    .replace(/^#/, '')
    .split('&')
    .find((part) => part.startsWith(tokenPrefix))
    ?.slice(tokenPrefix.length)
}

export function decodedAccessToken(written: string): string | undefined {
  try {
    return accessTokenSchema.safeParse(decodeURIComponent(written)).data
  } catch {
    return undefined
  }
}

function parsedUrl(text: string): URL | undefined {
  try {
    return new URL(text)
  } catch {
    return undefined
  }
}

function isTestOrigin(origin: URL | undefined): boolean {
  return origin?.protocol === 'http:' && origin.hostname === 'localhost'
}

function linksOf(text: string, pageUrl: URL | undefined): string[] {
  const links = isTestOrigin(pageUrl) ? httpAndHttpsLinks : httpsLinks

  return [...text.matchAll(links)].map((match) => match[1] ?? '')
}

function readLink(link: string, pageUrl: URL | undefined): ActivationText {
  const url = parsedUrl(link.replace(trailingPunctuation, ''))
  if (url === undefined) {
    return { outcome: ActivationTextOutcome.NotAToken }
  }

  if (url.origin !== pageUrl?.origin) {
    return { outcome: ActivationTextOutcome.OtherSite }
  }

  const written = fragmentTokenText(url.hash)
  const token = written === undefined ? undefined : decodedAccessToken(written)

  return token === undefined
    ? { outcome: ActivationTextOutcome.NoToken }
    : { outcome: ActivationTextOutcome.Link, token }
}

function namesTheAppWithoutItsScheme(text: string, pageUrl: URL | undefined): boolean {
  return pageUrl !== undefined && text.toLowerCase().includes(`${pageUrl.host}/#${tokenPrefix}`)
}

function readTextWithoutLink(text: string, pageUrl: URL | undefined): ActivationText {
  const token = accessTokenSchema.safeParse(text.trim())
  if (token.success) {
    return { outcome: ActivationTextOutcome.Token, token: token.data }
  }

  return httpScheme.test(text) || namesTheAppWithoutItsScheme(text, pageUrl)
    ? { outcome: ActivationTextOutcome.NotHttps }
    : { outcome: ActivationTextOutcome.NotAToken }
}

export function readActivationText(text: string, pageOrigin: string): ActivationText {
  if (text.length > maximumActivationTextLength) {
    return { outcome: ActivationTextOutcome.NotAToken }
  }

  const pageUrl = parsedUrl(pageOrigin)
  const [link, ...otherLinks] = linksOf(text, pageUrl)
  if (link === undefined) {
    return readTextWithoutLink(text, pageUrl)
  }

  return otherLinks.length > 0 ? { outcome: ActivationTextOutcome.SeveralLinks } : readLink(link, pageUrl)
}
