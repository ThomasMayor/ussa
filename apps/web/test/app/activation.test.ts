import { defaultClientStore } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { activate, ActivationOutcome, OpenedLinkKind, reloadForALinkOpenedHere } from '../../src/app/activation.ts'
import type { DeviceStore } from '../../src/platform/device-store.ts'
import { openClientStorage } from '../../src/storage/client-store.ts'
import { asksNothing, refusingDeviceStore } from '../support/client-storage.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const newerToken = 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2'

function memoryDeviceStore(stored?: string): DeviceStore {
  let text = stored

  return {
    load: () => Promise.resolve(text),
    save: (next) => {
      text = next

      return Promise.resolve(true)
    },
    onChangedElsewhere: () => () => undefined,
    keepData: asksNothing,
  }
}

async function setUp(hash: string, storedToken?: string) {
  const stored =
    storedToken === undefined ? undefined : JSON.stringify({ ...defaultClientStore(), accessToken: storedToken })
  const storage = await openClientStorage(memoryDeviceStore(stored))

  const history = { replaceState: vi.fn<(data: unknown, unused: string, url?: string) => void>() }
  const location = { hash, pathname: '/', search: '' }
  return { storage, history, location }
}

describe('activation link (research R4, FR-023)', () => {
  it('reads the token of the activation link, stores it and removes the fragment', async () => {
    const { storage, history, location } = await setUp(`#token=${accessToken}`)

    expect(await activate({ location, history, storage })).toEqual({
      outcome: ActivationOutcome.Activated,
      accessToken,
    })
    expect(storage.read().accessToken).toBe(accessToken)
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/')
  })

  it('keeps the path and query of the page when it removes the fragment', async () => {
    const { storage, history } = await setUp('')
    await activate({
      location: { hash: `#token=${accessToken}`, pathname: '/app/', search: '?source=link' },
      history,
      storage,
    })
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/app/?source=link')
  })

  it('reads an encoded token', async () => {
    const encoded = `${accessToken}+/=`
    const { storage, history, location } = await setUp(`#token=${encodeURIComponent(encoded)}`)
    expect(await activate({ location, history, storage })).toMatchObject({ accessToken: encoded })
  })

  it('keeps the + / = of a raw base64 token, as written by openssl rand -base64 32 (research R15)', async () => {
    const base64Token = 'q+3J/k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2Oo='
    const { storage, history, location } = await setUp(`#token=${base64Token}`)
    expect(await activate({ location, history, storage })).toMatchObject({ accessToken: base64Token })
  })

  it.each(['short-token', `${accessToken.slice(0, 20)} ${accessToken.slice(20)}`, `${accessToken}%0A`, '%E0%A4%A'])(
    'refuses the token %j, removes it from the address and stays not activated',
    async (token) => {
      const { storage, history, location } = await setUp(`#token=${token}`)
      expect(await activate({ location, history, storage })).toEqual({ outcome: ActivationOutcome.NotActivated })
      expect(history.replaceState).toHaveBeenCalledWith(null, '', '/')
      expect(storage.read()).not.toHaveProperty('accessToken')
    },
  )

  it('uses the stored token when the address has no activation link', async () => {
    const { storage, history, location } = await setUp('', accessToken)
    expect(await activate({ location, history, storage })).toEqual({
      outcome: ActivationOutcome.Activated,
      accessToken,
    })
    expect(history.replaceState).not.toHaveBeenCalled()
  })

  it('is not activated without a link and without a stored token', async () => {
    const { storage, history, location } = await setUp('')
    expect(await activate({ location, history, storage })).toEqual({ outcome: ActivationOutcome.NotActivated })
  })

  it('removes an empty token from the address and stays not activated', async () => {
    const { storage, history, location } = await setUp('#token=')
    expect(await activate({ location, history, storage })).toEqual({ outcome: ActivationOutcome.NotActivated })
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/')
  })

  it('leaves a fragment without a token alone', async () => {
    const { storage, history, location } = await setUp('#section', accessToken)
    await activate({ location, history, storage })
    expect(history.replaceState).not.toHaveBeenCalled()
  })

  it('still activates the session when the storage cannot be written, as in a private window', async () => {
    const history = { replaceState: vi.fn<(data: unknown, unused: string, url?: string) => void>() }
    const storage = await openClientStorage(refusingDeviceStore())
    const location = { hash: `#token=${accessToken}`, pathname: '/', search: '' }
    expect(await activate({ location, history, storage })).toEqual({
      outcome: ActivationOutcome.Activated,
      accessToken,
    })
  })
})

describe('an activation link opened in an activated app (006 FR-006b)', () => {
  it('keeps the token in use and gives the one of the link to check, the address losing its fragment at once', async () => {
    const { storage, history, location } = await setUp(`#token=${newerToken}`, accessToken)

    const activating = activate({ location, history, storage })
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/')

    expect(await activating).toEqual({
      outcome: ActivationOutcome.Activated,
      accessToken,
      openedLink: { kind: OpenedLinkKind.ToCheck, token: newerToken },
    })
    expect(storage.read().accessToken).toBe(accessToken)
  })

  it.each(['', 'short-token', '%E0%A4%A'])(
    'keeps the token in use and says that the link is malformed for the token %j',
    async (token) => {
      const { storage, history, location } = await setUp(`#token=${token}`, accessToken)

      expect(await activate({ location, history, storage })).toEqual({
        outcome: ActivationOutcome.Activated,
        accessToken,
        openedLink: { kind: OpenedLinkKind.Malformed },
      })
      expect(history.replaceState).toHaveBeenCalledWith(null, '', '/')
      expect(storage.read().accessToken).toBe(accessToken)
    },
  )

  it('opens as usual for the link of the token already in use: nothing to check, nothing to say', async () => {
    const { storage, history, location } = await setUp(`#token=${accessToken}`, accessToken)

    expect(await activate({ location, history, storage })).toEqual({
      outcome: ActivationOutcome.Activated,
      accessToken,
    })
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/')
  })
})

describe('an activation link opened in the page already shown (006 FR-004, FR-006b)', () => {
  function pageAt(hash: string) {
    const page = Object.assign(new EventTarget(), { location: { hash, reload: vi.fn<() => void>() } })
    reloadForALinkOpenedHere(page)

    return page
  }

  it('loads the page again, so that the link is read as any opened link', () => {
    const page = pageAt('')
    page.location.hash = `#token=${accessToken}`
    page.dispatchEvent(new Event('hashchange'))

    expect(page.location.reload).toHaveBeenCalledTimes(1)
  })

  it('leaves the page alone for another fragment', () => {
    const page = pageAt('')
    page.location.hash = '#section'
    page.dispatchEvent(new Event('hashchange'))

    expect(page.location.reload).not.toHaveBeenCalled()
  })
})
