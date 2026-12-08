import { Component, type ComponentChildren, render } from 'preact'
import { AnnouncerProvider } from '../app/announcer.tsx'
import { UpdateMessage } from '../app/update-message.tsx'
import { UpdateShownProvider, useUpdateShown } from '../app/update-shown.ts'
import { type UpdateEnvironment, useAppUpdate } from '../app/use-app-update.ts'
import { Brand } from '../board/board-header.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'
import { InternalErrorDisplay } from './internal-error-display.tsx'
import { InternalFailure } from './internal-failure.ts'

interface AppErrorBoundaryProps {
  hasStarted: () => boolean
  onReload: () => void
  children: ComponentChildren
}

interface AppErrorBoundaryState {
  failure: InternalFailure | undefined
}

function AppFailure({ failure, onReload }: { failure: InternalFailure; onReload: () => void }) {
  const updateShown = useUpdateShown()

  return (
    <AnnouncerProvider>
      <div className="app-shell">
        <InternalErrorDisplay
          header={
            <header className="board-header brand-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
              <Brand />
            </header>
          }
          covered={false}
          failure={failure}
          triedAgain={false}
          offersHomePage={false}
          onWay={onReload}
        />
        {updateShown ? <UpdateMessage shown /> : null}
      </div>
    </AnnouncerProvider>
  )
}

class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = { failure: undefined }

  override componentDidCatch(error: unknown): void {
    reportError(error)
    this.setState({ failure: this.props.hasStarted() ? InternalFailure.App : InternalFailure.Start })
  }

  override render() {
    const { failure } = this.state

    return failure === undefined ? this.props.children : <AppFailure failure={failure} onReload={this.props.onReload} />
  }
}

function UpdatedApp({ updates, children }: { updates: UpdateEnvironment | undefined; children: ComponentChildren }) {
  return <UpdateShownProvider value={useAppUpdate(updates)}>{children}</UpdateShownProvider>
}

export interface StartedApp {
  app: ComponentChildren
  riderActed: boolean
}

export interface AppStart {
  root: HTMLElement
  start: () => Promise<StartedApp>
  updates?: Omit<UpdateEnvironment, 'riderActedAtLaunch'>
  onReload: () => void
}

async function startedOrFailed({ start, onReload }: AppStart): Promise<StartedApp> {
  try {
    return await start()
  } catch (error) {
    reportError(error)

    return { riderActed: false, app: <AppFailure failure={InternalFailure.Start} onReload={onReload} /> }
  }
}

export async function startApp(appStart: AppStart): Promise<void> {
  const { root, updates, onReload } = appStart
  const { app, riderActed } = await startedOrFailed(appStart)
  let started = false
  root.replaceChildren()
  render(
    <UpdatedApp updates={updates === undefined ? undefined : { ...updates, riderActedAtLaunch: riderActed }}>
      <AppErrorBoundary hasStarted={() => started} onReload={onReload}>
        {app}
      </AppErrorBoundary>
    </UpdatedApp>,
    root,
  )
  started = true
}
