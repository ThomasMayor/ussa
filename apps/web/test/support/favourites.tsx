import type { ComponentChildren } from 'preact'
import { FavouritesProvider } from '../../src/favourites/favourite-toggle.tsx'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { useClientStore } from '../../src/storage/use-client-store.ts'
import { ScreenMessageProvider } from '../../src/ui/screen-message.tsx'
import { type Announced, renderAnnounced } from './announced.tsx'
import { memoryClientStorage } from './client-storage.ts'

function WithFavourites({ storage, children }: { storage: ClientStorage; children: ComponentChildren }) {
  const { snapshot, update } = useClientStore(storage)

  return (
    <FavouritesProvider value={{ favourites: snapshot.favourites, update }}>
      <ScreenMessageProvider screenKey="test">{children}</ScreenMessageProvider>
    </FavouritesProvider>
  )
}

export interface RenderedWithFavourites extends Announced {
  storage: ClientStorage
}

export function renderWithFavourites(
  ui: ComponentChildren,
  storage: ClientStorage = memoryClientStorage(),
): RenderedWithFavourites {
  const rendered = renderAnnounced(<WithFavourites storage={storage}>{ui}</WithFavourites>)

  return {
    storage,
    rerender: (next) => {
      rendered.rerender(<WithFavourites storage={storage}>{next}</WithFavourites>)
    },
    unmount: rendered.unmount,
  }
}
