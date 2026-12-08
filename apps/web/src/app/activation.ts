import { decodedAccessToken, fragmentTokenText } from '@nearby-departures/core'
import type { ClientStorage } from '../storage/client-store.ts'

export enum ActivationOutcome {
  Activated = 'Activated',
  NotActivated = 'NotActivated',
}

export enum OpenedLinkKind {
  ToCheck = 'ToCheck',
  Malformed = 'Malformed',
}

export type OpenedLink = { kind: OpenedLinkKind.ToCheck; token: string } | { kind: OpenedLinkKind.Malformed }

export interface Activated {
  outcome: ActivationOutcome.Activated
  accessToken: string
  openedLink?: OpenedLink
}

export interface NotActivated {
  outcome: ActivationOutcome.NotActivated
}

export type ActivationResult = Activated | NotActivated

export interface LocationLike {
  hash: string
  pathname: string
  search: string
}

export interface HistoryLike {
  replaceState(data: unknown, unused: string, url?: string): void
}

export interface ActivationContext {
  location: LocationLike
  history: HistoryLike
  storage: Pick<ClientStorage, 'read' | 'update'>
}

export interface OpenedPage extends EventTarget {
  readonly location: { readonly hash: string; reload(): void }
}

function activationWith(storedToken: string | undefined): ActivationResult {
  return storedToken === undefined
    ? { outcome: ActivationOutcome.NotActivated }
    : { outcome: ActivationOutcome.Activated, accessToken: storedToken }
}

function activatedWithALink(storedToken: string, linkToken: string | undefined): ActivationResult {
  const activated: Activated = { outcome: ActivationOutcome.Activated, accessToken: storedToken }

  if (linkToken === storedToken) {
    return activated
  }

  return {
    ...activated,
    openedLink:
      linkToken === undefined ? { kind: OpenedLinkKind.Malformed } : { kind: OpenedLinkKind.ToCheck, token: linkToken },
  }
}

export async function activate({ location, history, storage }: ActivationContext): Promise<ActivationResult> {
  const storedToken = storage.read().accessToken
  const written = fragmentTokenText(location.hash)
  if (written === undefined) {
    return activationWith(storedToken)
  }

  history.replaceState(null, '', `${location.pathname}${location.search}`)
  const linkToken = decodedAccessToken(written)

  if (storedToken !== undefined) {
    return activatedWithALink(storedToken, linkToken)
  }

  if (linkToken !== undefined) {
    await storage.update((store) => ({ ...store, accessToken: linkToken }))
  }

  return activationWith(linkToken)
}

export function reloadForALinkOpenedHere(page: OpenedPage): void {
  page.addEventListener('hashchange', () => {
    if (fragmentTokenText(page.location.hash) !== undefined) {
      page.location.reload()
    }
  })
}
