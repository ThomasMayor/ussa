import type { ClientStore, FavouriteEntry, RemovedFavourite } from '@nearby-departures/core'
import { defaultClientStore } from '@nearby-departures/core'
import { act, fireEvent, screen, within } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { vi } from 'vitest'
import { FavouritesList } from '../../src/favourites/favourites-list.tsx'
import { t } from '../../src/i18n/t.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { ScreenMessageStrip } from '../../src/ui/screen-message.tsx'
import { renderWithFavourites } from './favourites.tsx'
import { nextFrame } from './frames.ts'

export function storeWith(favourites: FavouriteEntry[]): ClientStore {
  return { ...defaultClientStore(), favourites }
}

function List({ onOpen }: { onOpen: (entry: FavouriteEntry) => void }) {
  const [undo, setUndo] = useState<RemovedFavourite | undefined>(undefined)

  return (
    <>
      <ScreenMessageStrip />
      <FavouritesList
        title={t('favourites.title')}
        empty={<p>{t('favourites.empty.title')}</p>}
        undo={undo}
        onUndoChange={setUndo}
        onOpen={onOpen}
      />
      <button type="button">{t('board.back')}</button>
    </>
  )
}

export function renderList(storage: ClientStorage) {
  const onOpen = vi.fn<(entry: FavouriteEntry) => void>()
  renderWithFavourites(<List onOpen={onOpen} />, storage)

  return { onOpen, storage }
}

export async function tap(element: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(element)
    await Promise.resolve()
  })
  await nextFrame()
}

export function heard(): string {
  return screen.getByRole('status').textContent.trim()
}

export function items(): HTMLElement[] {
  return within(screen.getByRole('list')).getAllByRole('listitem')
}

export function openButton(stop: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${stop}`) })
}

export async function startEditing(): Promise<void> {
  await tap(screen.getByRole('button', { name: t('favourites.edit') }))
}

export function control(name: string): HTMLElement {
  return screen.getByRole('button', { name })
}

export function storedIds(storage: ClientStorage): string[] {
  return storage.read().favourites.map(({ id }) => id)
}
