import { never } from '@nearby-departures/core'
import { useQueryClient } from '@tanstack/react-query'
import { AboutScreen } from '../about/about-screen.tsx'
import type { Access } from '../activation/access.ts'
import { AccessProvider } from '../activation/access-context.ts'
import { FirstActivationField } from '../activation/activation-field.tsx'
import { OpenedLinkProvider } from '../activation/opened-link.tsx'
import { askAgainWhatWasRefused } from '../activation/refused-answers.ts'
import { ScanProvider, useScan } from '../activation/scan-overlay.tsx'
import { ScreenErrorBoundary } from '../errors/screen-error-boundary.tsx'
import { HelpScreen } from '../help/help-screen.tsx'
import { AppMenuProvider } from '../menu/app-menu.tsx'
import { menuEntryOf, menuEntryScreen, menuPickOf, returnsToStart } from '../menu/menu-entry.ts'
import type { GeolocationLike } from '../position/position-source.ts'
import { t } from '../i18n/t.ts'
import { activationRequiredMessage } from '../states/state-copy.ts'
import { StateMessageScreen } from '../states/state-message.tsx'
import { type KeptDataOutcome, runsInstalled } from '../platform/device-store.ts'
import type { ClientStorage } from '../storage/client-store.ts'
import { ActivationOutcome, type ActivationResult } from './activation.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { AnnouncerProvider } from './announcer.tsx'
import { launchScreenOf } from './launch.ts'
import { ActivatedScreens, type AppApiClient } from './app-screens.tsx'
import type { MapApi } from './screen-rules.ts'
import { returnTargetElement } from './return-target.ts'
import type { Timing } from './timing.ts'
import { UpdateMessage } from './update-message.tsx'
import { useUpdateShown } from './update-shown.ts'
import { useScreensSession } from './use-screens-session.ts'
import {
  ArrivalKind,
  Overlay,
  type ReturnTarget,
  type Screen,
  type ScreenHistory,
  ScreenKind,
  useScreenHistory,
} from './use-screen-history.ts'

export interface AppProps {
  activation: ActivationResult
  access: Access
  timing: Timing
  apiClient: AppApiClient
  mapApi?: MapApi | undefined
  geolocation: GeolocationLike | undefined
  storage: ClientStorage
  keepData?: (() => Promise<KeptDataOutcome>) | undefined
}

function failurePlaceOf(screen: Screen): string {
  return JSON.stringify({ ...screen, returnTo: undefined })
}

function reloadTheApp(): void {
  window.location.reload()
}

function forgetTheScreenOfThePage(): void {
  window.history.replaceState(null, '')
}

function NotActivatedScreen({ arrival, returnTo }: { arrival: ArrivalKind; returnTo: ReturnTarget | undefined }) {
  const arrivedWith = useRef({ arrival, returnTo })
  const scans = useScan() !== undefined

  useLayoutEffect(() => {
    if (arrivedWith.current.arrival === ArrivalKind.Returned) {
      returnTargetElement(document.body, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  return (
    <StateMessageScreen message={activationRequiredMessage(scans)}>
      <FirstActivationField onActivate={forgetTheScreenOfThePage} />
      {runsInstalled(window) ? (
        <p className="activation-installed">{t('state.notActivated.installed', { app: t('app.name') })}</p>
      ) : null}
      <p className="activation-signature">{t('app.signature')}</p>
    </StateMessageScreen>
  )
}

function BeforeActivationScreens({ history }: { history: ScreenHistory }) {
  const { screen, arrival, back } = history

  switch (screen.kind) {
    case ScreenKind.Help:
      return <HelpScreen onBack={back} arrival={arrival} returnTo={screen.returnTo} />
    case ScreenKind.About:
      return <AboutScreen onBack={back} arrival={arrival} returnTo={screen.returnTo} />
    case ScreenKind.Board:
    case ScreenKind.Search:
    case ScreenKind.Stop:
    case ScreenKind.Settings:
    case ScreenKind.Start:
    case ScreenKind.Favourites:
    case ScreenKind.Line:
    case ScreenKind.ReplaceActivation:
      return <NotActivatedScreen arrival={arrival} returnTo={screen.returnTo} />
    default:
      return never(screen)
  }
}

interface ShellProps extends AppProps {
  activated: boolean
  activatedHere: boolean
  updateShown: boolean
}

function AppShell({
  activated,
  activatedHere,
  updateShown,
  apiClient,
  mapApi,
  geolocation,
  storage,
  timing,
  keepData,
}: ShellProps) {
  const [launch] = useState(() => ({ activated, ...launchScreenOf(storage.read()) }))
  const history = useScreenHistory(launch)
  const session = useScreensSession({ screen: history.screen, storage, mapApi })
  const current = menuEntryOf(history.screen)

  return (
    <AppMenuProvider
      open={history.overlay === Overlay.Menu}
      current={current}
      onOpen={history.openMenu}
      onClose={history.closeMenu}
      pickOf={(entry) => menuPickOf(entry, activated, current)}
      onCloseToCard={history.screen.kind === ScreenKind.Board ? history.closeMenu : history.openStart}
      onOpenEntry={(entry) => {
        if (returnsToStart(entry)) {
          history.openStart()
          return
        }

        history.openFromMenu(menuEntryScreen(entry))
      }}
    >
      <ScanProvider history={history}>
        <ScreenErrorBoundary
          place={failurePlaceOf(history.screen)}
          covered={history.overlay !== undefined}
          onHomePage={activated && history.screen.kind !== ScreenKind.Start ? history.openStart : undefined}
          onReload={reloadTheApp}
        >
          {activated ? (
            <ActivatedScreens
              history={history}
              session={session}
              activatedHere={activatedHere}
              apiClient={apiClient}
              mapApi={mapApi}
              geolocation={geolocation}
              storage={storage}
              timing={timing}
              keepData={keepData}
            />
          ) : (
            <BeforeActivationScreens history={history} />
          )}
        </ScreenErrorBoundary>
      </ScanProvider>
      <UpdateMessage shown={updateShown} />
    </AppMenuProvider>
  )
}

enum ShellKey {
  BeforeActivation = 'BeforeActivation',
  Activated = 'Activated',
}

function useActivated(launchedActivated: boolean, access: Access): boolean {
  const queryClient = useQueryClient()
  const [activated, setActivated] = useState(launchedActivated)

  useEffect(
    () =>
      access.onChange(() => {
        setActivated(true)
        askAgainWhatWasRefused(queryClient)
      }),
    [access, queryClient],
  )

  return activated
}

function ActivationShell(props: AppProps) {
  const launchedActivated = props.activation.outcome === ActivationOutcome.Activated
  const activated = useActivated(launchedActivated, props.access)
  const updateShown = useUpdateShown()

  return (
    <AppShell
      key={activated ? ShellKey.Activated : ShellKey.BeforeActivation}
      {...props}
      activated={activated}
      activatedHere={activated && !launchedActivated}
      updateShown={updateShown}
    />
  )
}

export function App(props: AppProps) {
  const { activation, access } = props
  const openedLink = activation.outcome === ActivationOutcome.Activated ? activation.openedLink : undefined

  return (
    <AnnouncerProvider>
      <AccessProvider value={access}>
        <OpenedLinkProvider openedLink={openedLink}>
          <ActivationShell {...props} />
        </OpenedLinkProvider>
      </AccessProvider>
    </AnnouncerProvider>
  )
}
