import { defaultClientStore } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Access } from '../../src/activation/access.ts'
import { AccessProvider } from '../../src/activation/access-context.ts'
import { ReplaceActivationScreen } from '../../src/activation/replace-activation-screen.tsx'
import { AccessCheck } from '../../src/api/api-client.ts'
import { ArrivalKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { AppMenuProvider } from '../../src/menu/app-menu.tsx'
import { MenuPick } from '../../src/menu/menu-entry.ts'
import { accessOver, heldCheck, newToken, tokenInUse } from '../support/access.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'

const activatedStore = { ...defaultClientStore(), accessToken: tokenInUse }
const kept = t('replace.kept', { app: t('app.name') })

function renderReplace(access: Access) {
  const onBack = vi.fn<() => void>()
  const view = renderAnnounced(
    <AccessProvider value={access}>
      <ReplaceActivationScreen onBack={onBack} arrival={ArrivalKind.Opened} returnTo={undefined} />
    </AccessProvider>,
  )

  return { onBack, ...view }
}

function field(): HTMLInputElement | null {
  return screen.queryByLabelText<HTMLInputElement>(t('replace.field.label'))
}

async function replaceWith(text: string): Promise<void> {
  const shown = field()
  if (shown === null) {
    throw new Error('The field is not shown')
  }

  fireEvent.input(shown, { target: { value: text } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: t('replace.confirm') }))
    await Promise.resolve()
  })
}

function focusedText(): string | undefined {
  return document.activeElement?.textContent
}

afterEach(() => {
  cleanup()
})

describe('« Remplacer mon activation » (006 FR-006a, evaluation rule 31)', () => {
  it('opens on its heading, with the sentence that the activation stays, and shows the token in use nowhere (AS-9)', () => {
    renderReplace(accessOver(memoryClientStorage(activatedStore)))

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: t('settings.activation.replace') }),
    )
    expect(screen.getByRole('heading', { level: 2, name: t('replace.card.title') })).toBeDefined()
    expect(document.body.innerHTML).not.toContain(tokenInUse)
    expect(field()?.value).toBe('')
    expect(document.body.textContent).not.toContain(t('app.signature'))
  })

  it('says that it checks in place of the form, then that the new activation is in place (AS-7)', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const { onBack } = renderReplace({ ...accessOver(storage), check: held.check })

    await replaceWith(newToken)
    expect(field()).toBeNull()
    expect(focusedText()).toBe(t('replace.checking'))
    expect(storage.read().accessToken).toBe(tokenInUse)

    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await storage.update((store) => store)
    })
    expect(await screen.findByText(t('replace.done'))).toBeDefined()
    expect(focusedText()).toBe(t('replace.done'))
    expect(storage.read().accessToken).toBe(newToken)
    expect(screen.queryByText(t('replace.card.title'))).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: t('replace.backToSettings') }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it.each([
    [AccessCheck.Refused, t('replace.refusal.refused')],
    [AccessCheck.Unreachable, t('replace.refusal.unreachable')],
  ])('comes back to an empty form after the check answered %s, in the warning tone (AS-8)', async (outcome, text) => {
    const storage = memoryClientStorage(activatedStore)
    renderReplace(accessOver(storage, outcome))

    await replaceWith(newToken)
    const note = (await screen.findByText(`${text} ${kept}`)).closest('p')

    expect(document.activeElement).toBe(note)
    expect(note?.classList.contains('status-banner-warn')).toBe(true)
    expect(field()?.value).toBe('')
    expect(storage.read().accessToken).toBe(tokenInUse)
  })

  it('says that the phone could not keep the new activation', async () => {
    renderReplace(accessOver(refusingClientStorage(activatedStore)))

    await replaceWith(newToken)

    expect(await screen.findByText(`${t('replace.refusal.notKept')} ${kept}`)).toBeDefined()
  })

  it('says a cancel quietly, the activation kept, and ignores the late answer', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    renderReplace({ ...accessOver(storage), check: held.check })
    await replaceWith(newToken)

    fireEvent.click(screen.getByRole('button', { name: t('replace.cancel') }))
    const note = (await screen.findByText(`${t('replace.refusal.cancelled')} ${kept}`)).closest('p')
    expect(document.activeElement).toBe(note)
    expect(note?.classList.contains('status-banner-quiet')).toBe(true)

    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await storage.update((store) => store)
    })
    expect(storage.read().accessToken).toBe(tokenInUse)
    expect(screen.queryByText(t('replace.done'))).toBeNull()
  })

  it('cancels the check when the rider leaves the screen', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const { unmount } = renderReplace({ ...accessOver(storage), check: held.check })
    await replaceWith(newToken)

    unmount()
    held.answer(AccessCheck.Accepted)
    await storage.update((store) => store)

    expect(held.check.mock.calls[0]?.[1]?.aborted).toBe(true)
    expect(storage.read().accessToken).toBe(tokenInUse)
  })

  it('says the outcome without taking the focus out of the open menu', async () => {
    const held = heldCheck()
    const access = { ...accessOver(memoryClientStorage(activatedStore)), check: held.check }
    const screenUnder = (open: boolean) => (
      <AppMenuProvider
        open={open}
        current={undefined}
        onOpen={() => undefined}
        onClose={() => undefined}
        pickOf={() => MenuPick.OpensScreen}
        onOpenEntry={() => undefined}
        onCloseToCard={() => undefined}
      >
        <AccessProvider value={access}>
          <ReplaceActivationScreen onBack={() => undefined} arrival={ArrivalKind.Opened} returnTo={undefined} />
        </AccessProvider>
      </AppMenuProvider>
    )
    const { rerender } = renderAnnounced(screenUnder(false))
    await replaceWith(newToken)
    rerender(screenUnder(true))
    const focused = document.activeElement

    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.getByRole('status').textContent.trim()).toBe(t('replace.done'))
    })
    expect(focused?.closest('nav')).not.toBeNull()
    expect(document.activeElement).toBe(focused)
  })

  it('asks the server nothing for a text that is not accepted, and says that the activation stays', async () => {
    const access = accessOver(memoryClientStorage(activatedStore))
    renderReplace(access)

    await replaceWith('bonjour')

    expect(screen.getByRole('alert').textContent).toBe(`${t('activation.refusal.notAToken')} ${kept}`)
    expect(access.check).not.toHaveBeenCalled()
  })

  it('never takes the focus back while the rider types after a refusal', async () => {
    renderReplace(accessOver(memoryClientStorage(activatedStore), AccessCheck.Refused))
    await replaceWith(newToken)
    await screen.findByText(`${t('replace.refusal.refused')} ${kept}`)
    await replaceWith('bonjour')

    field()?.focus()
    fireEvent.input(screen.getByLabelText(t('replace.field.label')), { target: { value: 'b' } })

    expect(document.activeElement).toBe(field())
  })
})
