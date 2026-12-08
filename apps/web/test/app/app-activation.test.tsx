import { ApiErrorCode, BoardScreenState, defaultClientStore } from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Access } from '../../src/activation/access.ts'
import { AccessCheck, type ApiClient, type ApiFailure, ApiOutcome } from '../../src/api/api-client.ts'
import { ActivationOutcome, type ActivationResult, OpenedLinkKind } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming } from '../../src/app/timing.ts'
import { historyEntryOf, ScreenKind } from '../../src/app/use-screen-history.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'
import { accessBeforeActivation, accessOver, heldCheck, newToken, tokenInUse } from '../support/access.ts'
import { fakeCamera, setMediaDevices } from '../support/camera.ts'
import { memoryClientStorage, refusingClientStorage, storageSharedWithAnotherTab } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { nextFrame } from '../support/frames.ts'

const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }
const activatedStore = { ...defaultClientStore(), accessToken: tokenInUse }
const notActivated: ActivationResult = { outcome: ActivationOutcome.NotActivated }
const activated: ActivationResult = { outcome: ActivationOutcome.Activated, accessToken: tokenInUse }
const refusal: ApiFailure = {
  outcome: ApiOutcome.Failed,
  state: BoardScreenState.NotActivated,
  code: ApiErrorCode.Unauthorized,
}
const kept = t('replace.kept', { app: t('app.name') })

interface Scene {
  activation: ActivationResult
  storage?: ClientStorage
  access?: Access
  refused?: readonly string[]
}

function renderApp({
  activation,
  storage = memoryClientStorage(activatedStore),
  access = accessOver(storage),
  refused = [],
}: Scene) {
  const geolocation = fakeGeolocation()
  const tokensAsked: (string | undefined)[] = []
  const refusedTokens = new Set<string | undefined>(refused)
  const answer = () => {
    tokensAsked.push(access.token())

    return refusedTokens.has(access.token())
  }

  const nearby = vi.fn<ApiClient['nearby']>(() =>
    Promise.resolve(
      answer() ? refusal : { outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) },
    ),
  )
  const searchStops = vi.fn<ApiClient['searchStops']>(() =>
    Promise.resolve(answer() ? refusal : { outcome: ApiOutcome.Ok, value: { stops: [] } }),
  )
  const keepData = vi.fn<() => Promise<never>>(() => new Promise(() => undefined))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={activation}
        access={access}
        apiClient={{ nearby, searchStops, stopBoard: vi.fn<ApiClient['stopBoard']>() }}
        geolocation={geolocation}
        storage={storage}
        timing={createTiming(undefined)}
        keepData={keepData}
      />
    </QueryClientProvider>,
  )

  return { geolocation, nearby, tokensAsked, refusedTokens, keepData, storage }
}

function activateWith(text: string): void {
  fireEvent.input(screen.getByLabelText(t('activation.field.label')), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: t('activation.confirm') }))
}

function departures(): HTMLElement | null {
  return screen.queryByRole('list', { name: t('board.departures') })
}

async function locate(geolocation: ReturnType<typeof fakeGeolocation>): Promise<void> {
  await waitFor(() => {
    expect(geolocation.currentOptions).toBeDefined()
  })
  await act(() => {
    geolocation.cachedFix(fix)
  })
}

async function openSettingsFromTheMenu(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: t('menu.open') }))
  fireEvent.click(
    within(screen.getByRole('navigation', { name: t('menu.open') })).getByRole('button', { name: t('settings.title') }),
  )
  await screen.findByRole('heading', { level: 1, name: t('settings.title') })
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  cleanup()
})

describe('a first activation from the field (006 FR-001, FR-003, AS-1, AS-2)', () => {
  it("opens the board with the token kept, as the opened link does, Page d'accueil one step back", async () => {
    const storage = memoryClientStorage()
    const access = accessBeforeActivation(storage)
    const { geolocation, tokensAsked, keepData } = renderApp({ activation: notActivated, storage, access })

    activateWith(`${window.location.origin}/#token=${newToken}`)
    await screen.findByRole('heading', { name: t('state.locating.title') })
    expect(storage.read().accessToken).toBe(newToken)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: t('state.locating.title') }))
    expect(access.check).not.toHaveBeenCalled()

    await locate(geolocation)
    await waitFor(() => {
      expect(departures()).not.toBeNull()
    })
    expect(tokensAsked).toEqual([newToken])
    await waitFor(() => {
      expect(keepData).toHaveBeenCalledTimes(1)
    })
    expect(historyEntryOf(window.history.state)).toMatchObject({ depth: 1, screen: { kind: ScreenKind.Board } })
    expect(window.location.href).not.toContain(newToken)

    await act(() => {
      window.history.back()
    })
    expect(await screen.findByRole('heading', { level: 1, name: t('start.title') })).toBeDefined()
  })

  it('opens on the launch screen even when the page was left on another one, as the link does', async () => {
    window.history.replaceState({ screen: { kind: ScreenKind.Settings }, depth: 2 }, '')
    const storage = memoryClientStorage()
    renderApp({ activation: notActivated, storage, access: accessBeforeActivation(storage) })

    activateWith(newToken)

    expect(await screen.findByRole('heading', { name: t('state.locating.title') })).toBeDefined()
    expect(historyEntryOf(window.history.state)).toMatchObject({ depth: 1, screen: { kind: ScreenKind.Board } })
  })

  it('says the title of the board once: it takes the focus and is not announced too', async () => {
    const storage = memoryClientStorage()
    renderApp({ activation: notActivated, storage, access: accessBeforeActivation(storage) })

    activateWith(newToken)
    await screen.findByRole('heading', { name: t('state.locating.title') })
    await nextFrame()
    await nextFrame()

    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('takes the activation another tab made, and leaves the rider on the screen they read', async () => {
    const storage = memoryClientStorage()
    const access = accessBeforeActivation(storage)
    renderApp({ activation: notActivated, storage, access })
    fireEvent.click(screen.getByRole('button', { name: t('menu.open') }))
    fireEvent.click(screen.getByRole('button', { name: t('help.title') }))
    await screen.findByRole('heading', { level: 1, name: t('help.title') })

    await act(async () => {
      await storage.update((store) => ({ ...store, accessToken: newToken }))
    })
    expect(screen.getByRole('heading', { level: 1, name: t('help.title') })).toBeDefined()

    await act(() => {
      window.history.back()
    })
    expect(await screen.findByRole('heading', { level: 1, name: t('start.title') })).toBeDefined()
  })

  it('works for the session on a phone that keeps nothing', async () => {
    const storage = refusingClientStorage()
    const { geolocation, tokensAsked } = renderApp({
      activation: notActivated,
      storage,
      access: accessBeforeActivation(storage),
    })

    activateWith(newToken)
    await locate(geolocation)

    await waitFor(() => {
      expect(departures()).not.toBeNull()
    })
    expect(tokensAsked).toEqual([newToken])
  })

  it('shows the signature as the last line of the screen, after everything else (evaluation rules 22 and 23)', () => {
    renderApp({ activation: notActivated, storage: memoryClientStorage() })
    const ways = screen.getByText(t('app.signature')).parentElement

    expect(ways?.previousElementSibling?.className).toBe('state-card state-tone-brand')
    expect(ways?.nextElementSibling).toBeNull()
    expect([...(ways?.children ?? [])].map((part) => part.className)).toEqual([
      'activation-form',
      'activation-signature',
    ])
  })
})

describe('« Activation requise » on a phone with a camera (006 FR-007, evaluation rule 22)', () => {
  afterEach(() => {
    setMediaDevices(undefined)
  })

  it('names the scan in its text and offers it after the field, before the signature', () => {
    const app = t('app.name')
    renderApp({ activation: notActivated, storage: memoryClientStorage() })
    expect(screen.getByText(t('state.notActivated.textNoCamera', { app }))).toBeDefined()
    cleanup()

    setMediaDevices(fakeCamera())
    renderApp({ activation: notActivated, storage: memoryClientStorage() })

    expect(screen.getByText(t('state.notActivated.text', { app }))).toBeDefined()
    expect(
      [...(screen.getByText(t('app.signature')).parentElement?.children ?? [])].map((part) => part.className),
    ).toEqual(['activation-form', 'activation-scan', 'activation-signature'])
  })

  it('releases the camera when another tab activates the app during the scan, and shows the board', async () => {
    const camera = fakeCamera()
    setMediaDevices(camera)
    const storage = memoryClientStorage()
    renderApp({ activation: notActivated, storage, access: accessBeforeActivation(storage) })
    fireEvent.click(screen.getByRole('button', { name: t('activation.scan') }))
    await waitFor(() => {
      expect(camera.getUserMedia).toHaveBeenCalledTimes(1)
    })
    const stream = camera.grant()

    await act(async () => {
      await storage.update((store) => ({ ...store, accessToken: newToken }))
    })

    expect(await screen.findByRole('heading', { name: t('state.locating.title') })).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(stream.tracks.map(({ readyState }) => readyState)).toEqual(['ended', 'ended'])

    await act(() => {
      window.history.back()
    })
    expect(await screen.findByRole('heading', { level: 1, name: t('start.title') })).toBeDefined()
  })

  it('offers it to an app refused by the server and in « Remplacer mon activation » too', async () => {
    setMediaDevices(fakeCamera())
    const { geolocation } = renderApp({ activation: activated, refused: [tokenInUse] })
    await locate(geolocation)
    await screen.findByRole('heading', { name: t('state.notActivated.refused.title') })
    expect(screen.getByRole('button', { name: t('activation.scan') })).toBeDefined()

    await openSettingsFromTheMenu()
    fireEvent.click(screen.getByRole('button', { name: t('settings.activation.replace') }))
    await screen.findByLabelText(t('replace.field.label'))
    expect(screen.getByRole('button', { name: t('activation.scan') })).toBeDefined()
  })
})

describe('the sentence of an installed app (evaluation rule 24)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('comes just before the signature, in an installed app only', () => {
    const sentence = t('state.notActivated.installed', { app: t('app.name') })
    renderApp({ activation: notActivated, storage: memoryClientStorage() })
    expect(screen.queryByText(sentence)).toBeNull()
    cleanup()

    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(display-mode: standalone)' }))
    renderApp({ activation: notActivated, storage: memoryClientStorage() })
    expect(screen.getByText(sentence).nextElementSibling).toBe(screen.getByText(t('app.signature')))
  })
})

describe('the app refused by the server (006 FR-001, AS-5)', () => {
  it('shows the refusal with the field, and asks again with the new token once it is pasted', async () => {
    const { geolocation, tokensAsked, refusedTokens, storage } = renderApp({ activation: activated })
    refusedTokens.add(tokenInUse)
    await locate(geolocation)
    expect(await screen.findByRole('heading', { name: t('state.notActivated.refused.title') })).toBeDefined()
    expect(screen.queryByText(t('app.signature'))).toBeNull()

    screen.getByRole('button', { name: t('activation.confirm') }).focus()
    activateWith(newToken)
    await locate(geolocation)

    await waitFor(() => {
      expect(departures()).not.toBeNull()
    })
    expect(document.activeElement?.matches(focusMarkSelector(FocusMark.List))).toBe(true)
    expect(tokensAsked).toEqual([tokenInUse, newToken])
    expect(storage.read().accessToken).toBe(newToken)
  })

  it('asks again for the same link, which the server may accept by now', async () => {
    const { geolocation, tokensAsked, refusedTokens } = renderApp({ activation: activated })
    refusedTokens.add(tokenInUse)
    await locate(geolocation)
    await screen.findByRole('heading', { name: t('state.notActivated.refused.title') })
    refusedTokens.clear()

    activateWith(tokenInUse)

    await waitFor(() => {
      expect(departures()).not.toBeNull()
    })
    expect(tokensAsked).toEqual([tokenInUse, tokenInUse])
  })

  it('offers the field in place of « Réessayer » in the search too, and searches again', async () => {
    const { geolocation, refusedTokens } = renderApp({ activation: activated })
    await act(() => {
      geolocation.cachedError(1)
    })
    refusedTokens.add(tokenInUse)
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'plainp' } })
    await screen.findByRole('heading', { name: t('search.failed.title') })
    expect(screen.queryByRole('button', { name: t('state.action.retry') })).toBeNull()

    activateWith(newToken)

    expect(await screen.findByRole('heading', { name: t('search.noResult.title') })).toBeDefined()
  })
})

describe('the search the app opened on, refused (Review E I2)', () => {
  it('says what it finds once activated, though nothing was typed', async () => {
    window.history.replaceState({ screen: { kind: ScreenKind.Search, query: 'plainp' }, depth: 1 }, '')
    renderApp({ activation: activated, refused: [tokenInUse] })
    await screen.findByRole('heading', { name: t('search.failed.title') })
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(t('state.notActivated.refused.title'))
    })

    activateWith(newToken)
    await screen.findByRole('heading', { name: t('search.noResult.title') })

    await waitFor(() => {
      expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('search.noResult.title')))
    })
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  })
})

describe('« Remplacer mon activation » from Paramètres (006 FR-006a)', () => {
  it('is reached from Paramètres, and the board refused before is asked again with the new token', async () => {
    const { geolocation, tokensAsked, refusedTokens } = renderApp({ activation: activated })
    refusedTokens.add(tokenInUse)
    await locate(geolocation)
    await screen.findByRole('heading', { name: t('state.notActivated.refused.title') })

    fireEvent.click(screen.getByRole('button', { name: t('menu.open') }))
    fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))
    fireEvent.click(await screen.findByRole('button', { name: t('settings.activation.replace') }))
    fireEvent.input(await screen.findByLabelText(t('replace.field.label')), { target: { value: newToken } })
    fireEvent.click(screen.getByRole('button', { name: t('replace.confirm') }))
    fireEvent.click(await screen.findByRole('button', { name: t('replace.backToSettings') }))
    const entry = await screen.findByRole('button', { name: t('settings.activation.replace') })
    await waitFor(() => {
      expect(document.activeElement).toBe(entry)
    })

    await act(() => {
      window.history.back()
    })
    await locate(geolocation)
    await waitFor(() => {
      expect(departures()).not.toBeNull()
    })
    expect(tokensAsked).toEqual([tokenInUse, newToken])
  })
})

describe('an activation link opened in an activated app (006 FR-006b, evaluation rule 32)', () => {
  const withALink: ActivationResult = { ...activated, openedLink: { kind: OpenedLinkKind.ToCheck, token: newToken } }

  function band(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.opened-link-band')
  }

  function closeControl(): HTMLElement | null {
    return screen.queryByRole('button', { name: t('openedLink.close') })
  }

  it('is checked under the header while the board works with the token in use, then takes its place', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const { geolocation, tokensAsked } = renderApp({
      activation: withALink,
      storage,
      access: { ...accessOver(storage), check: held.check },
    })
    expect(band()?.textContent).toBe(t('openedLink.checking'))
    expect(band()?.previousElementSibling?.tagName).toBe('HEADER')
    expect(band()?.classList.contains('status-banner-quiet')).toBe(true)
    expect(closeControl()).toBeNull()

    await locate(geolocation)
    await waitFor(() => {
      expect(tokensAsked).toEqual([tokenInUse])
    })
    expect(storage.read().accessToken).toBe(tokenInUse)

    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await storage.update((store) => store)
    })
    await waitFor(() => {
      expect(band()?.textContent).toBe(t('replace.done'))
    })
    expect(storage.read().accessToken).toBe(newToken)
    expect(departures()).not.toBeNull()
    expect(tokensAsked).toEqual([tokenInUse])
  })

  it.each([
    [AccessCheck.Refused, `${t('openedLink.refused')} ${kept}`],
    [AccessCheck.Unreachable, `${t('openedLink.unchecked')} ${kept} ${t('openedLink.again')}`],
  ])('keeps the working activation and says so when the check answers %s', async (outcome, text) => {
    const storage = memoryClientStorage(activatedStore)
    renderApp({ activation: withALink, storage, access: accessOver(storage, outcome) })

    await waitFor(() => {
      expect(band()?.textContent).toBe(text)
    })
    expect(band()?.classList.contains('status-banner-warn')).toBe(true)
    expect(storage.read().accessToken).toBe(tokenInUse)
    await waitFor(() => {
      expect(screen.getByRole('status').textContent.trim()).toBe(announce(text))
    })
  })

  it('says that the phone could not keep the activation of an accepted link', async () => {
    const storage = refusingClientStorage(activatedStore)
    renderApp({ activation: withALink, storage, access: accessOver(storage) })

    await waitFor(() => {
      expect(band()?.textContent).toBe(`${t('replace.refusal.notKept')} ${kept}`)
    })
  })

  it('gives way to an activation the rider makes meanwhile: its late answer writes nothing', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const pasted = 'pasted-token-0123456789abcdefghijklmnop'
    const access = { ...accessOver(storage), check: held.check }
    renderApp({ activation: withALink, storage, access })
    await waitFor(() => {
      expect(held.check).toHaveBeenCalledTimes(1)
    })

    await act(() => access.activate(pasted))
    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await storage.update((store) => store)
    })

    expect(storage.read().accessToken).toBe(pasted)
    await waitFor(() => {
      expect(band()).toBeNull()
    })
  })

  it('gives way without a word to a newer activation another tab has kept', async () => {
    const { storage, changeElsewhere, keptOnThePhone } = storageSharedWithAnotherTab(activatedStore)
    const held = heldCheck()
    const newer = 'newer-token-0123456789abcdefghijklmnopq'
    const access = { ...accessOver(storage), check: held.check }
    renderApp({ activation: withALink, storage, access })
    await waitFor(() => {
      expect(held.check).toHaveBeenCalledTimes(1)
    })

    await act(() => changeElsewhere(newer))
    await waitFor(() => {
      expect(band()).toBeNull()
    })
    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await storage.update((store) => store)
    })

    expect(keptOnThePhone()).toContain(newer)
    expect(access.token()).toBe(newer)
  })

  it('says that a link is malformed, in sand, and checks nothing', async () => {
    const storage = memoryClientStorage(activatedStore)
    const access = accessOver(storage)
    renderApp({ activation: { ...activated, openedLink: { kind: OpenedLinkKind.Malformed } }, storage, access })

    expect(band()?.textContent).toBe(`${t('openedLink.malformed')} ${kept}`)
    expect(band()?.classList.contains('status-banner-sand')).toBe(true)
    await waitFor(() => {
      expect(screen.getByRole('status').textContent.trim()).toBe(`${t('openedLink.malformed')} ${kept}`)
    })
    expect(access.check).not.toHaveBeenCalled()
  })

  it('goes away when the rider closes it, the focus on the board', async () => {
    const storage = memoryClientStorage(activatedStore)
    renderApp({ activation: withALink, storage, access: accessOver(storage, AccessCheck.Refused) })

    fireEvent.click(await screen.findByRole('button', { name: t('openedLink.close') }))

    expect(band()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: t('state.locating.title') }))
  })

  it('goes away when the rider leaves the screen that showed its outcome', async () => {
    const storage = memoryClientStorage(activatedStore)
    renderApp({ activation: withALink, storage, access: accessOver(storage, AccessCheck.Refused) })
    await screen.findByRole('button', { name: t('openedLink.close') })

    await openSettingsFromTheMenu()
    await act(() => {
      window.history.back()
    })
    await screen.findByRole('heading', { name: t('state.locating.title') })

    expect(band()).toBeNull()
  })

  it('still says its outcome on the board after a check that ended on another screen', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    renderApp({ activation: withALink, storage, access: { ...accessOver(storage), check: held.check } })
    await openSettingsFromTheMenu()
    await act(async () => {
      held.answer(AccessCheck.Refused)
      await storage.update((store) => store)
    })

    await act(() => {
      window.history.back()
    })
    await screen.findByRole('heading', { name: t('state.locating.title') })

    expect(band()?.textContent).toBe(`${t('openedLink.refused')} ${kept}`)
  })
})
