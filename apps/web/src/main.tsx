import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'
import { type Access, createAccessInUse } from './activation/access.ts'
import { createApiClient } from './api/api-client.ts'
import { ActivationOutcome, activate, reloadForALinkOpenedHere } from './app/activation.ts'
import { App } from './app/app.tsx'
import { browserPerformance, createTiming } from './app/timing.ts'
import { browserUpdatePage, reloadedForAFailedPartOf } from './app/use-app-update.ts'
import { applyAppName } from './app-name.ts'
import { startApp } from './errors/start-app.tsx'
import { browserDataKeeping, browserStorage, createBrowserDeviceStore } from './platform/device-store.ts'
import { keepDataAskedOnceMark, openClientStorage } from './storage/client-store.ts'
import './styles/base.css'
import './styles/header.css'
import './styles/banner.css'
import './styles/rows.css'
import './styles/times.css'
import './styles/states.css'
import './styles/search.css'
import './styles/menu.css'
import './styles/settings.css'
import './styles/favourites.css'
import './styles/hide-lines.css'
import './styles/help.css'
import './styles/about.css'
import './styles/line.css'
import './styles/map.css'
import './styles/map-marks.css'
import './styles/place.css'
import './styles/update.css'
import './styles/activation.css'
import './styles/scan.css'
import './styles/layout.css'

async function start() {
  const timing = createTiming(browserPerformance())
  timing.markStart()
  const deviceStore = createBrowserDeviceStore(browserStorage(), window, browserDataKeeping(window))
  const storage = await openClientStorage(deviceStore)
  const activation = await activate({ location: window.location, history: window.history, storage })
  const activated = activation.outcome === ActivationOutcome.Activated ? activation : undefined
  const accessInUse = createAccessInUse(storage, activated?.accessToken)
  const apiClient = createApiClient({
    fetch: (input, init) => fetch(input, init),
    accessToken: accessInUse.token,
  })
  const access: Access = { ...accessInUse, check: (token, signal) => apiClient.checkAccess(token, signal) }
  reloadForALinkOpenedHere(window)

  return {
    riderActed: activated?.openedLink !== undefined,
    app: (
      <QueryClientProvider client={new QueryClient()}>
        <App
          activation={activation}
          access={access}
          apiClient={apiClient}
          mapApi={apiClient}
          geolocation={navigator.geolocation}
          storage={storage}
          timing={timing}
          keepData={() => deviceStore.keepData(keepDataAskedOnceMark(storage))}
        />
      </QueryClientProvider>
    ),
  }
}

applyAppName(document)
const root = document.getElementById('root')
if (root === null) {
  throw new Error('The page has no #root element')
}

await startApp({
  root,
  start,
  updates: {
    register: registerSW,
    page: browserUpdatePage(window),
    reloadedForAFailedPart: reloadedForAFailedPartOf(window.history.state),
  },
  onReload: () => {
    window.location.reload()
  },
})
