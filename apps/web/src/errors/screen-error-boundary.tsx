import { never } from '@nearby-departures/core'
import { Component, type ComponentChildren } from 'preact'
import { launchedElement } from '../app/return-target.ts'
import { BrandHeader } from '../board/board-header.tsx'
import { InternalErrorDisplay } from './internal-error-display.tsx'
import { InternalFailure, WayForward } from './internal-failure.ts'

interface ScreenErrorBoundaryProps {
  place: string
  covered?: boolean
  onHomePage: (() => void) | undefined
  onReload: () => void
  children: ComponentChildren
}

interface ScreenErrorBoundaryState {
  place: string | undefined
  failed: boolean
  triedAgain: boolean
}

export const heldAfterATryMilliseconds = 10_000

export class ScreenErrorBoundary extends Component<ScreenErrorBoundaryProps, ScreenErrorBoundaryState> {
  override state: ScreenErrorBoundaryState = { place: undefined, failed: false, triedAgain: false }
  lastTry: { place: string; at: number } | undefined

  static override getDerivedStateFromProps(
    { place }: ScreenErrorBoundaryProps,
    state: ScreenErrorBoundaryState,
  ): ScreenErrorBoundaryState | null {
    return place === state.place ? null : { place, failed: false, triedAgain: false }
  }

  override componentDidCatch(error: unknown): void {
    const { place } = this.props
    const triedAgain = this.lastTry?.place === place && performance.now() - this.lastTry.at < heldAfterATryMilliseconds

    reportError(error)
    this.setState({ failed: true, triedAgain })
  }

  override componentDidUpdate(_props: ScreenErrorBoundaryProps, before: ScreenErrorBoundaryState): void {
    const isDrawnAgain = before.failed && !this.state.failed && before.place === this.state.place

    if (isDrawnAgain && document.activeElement === document.body) {
      launchedElement(document.body)?.focus()
    }
  }

  goOn(way: WayForward): void {
    switch (way) {
      case WayForward.TryAgain:
        this.lastTry = { place: this.props.place, at: performance.now() }
        this.setState({ failed: false })
        return
      case WayForward.HomePage:
        this.props.onHomePage?.()
        return
      case WayForward.Reload:
        this.props.onReload()
        return
      default:
        never(way)
    }
  }

  override render() {
    const { failed, triedAgain } = this.state

    if (!failed) {
      return this.props.children
    }

    return (
      <InternalErrorDisplay
        header={<BrandHeader />}
        covered={this.props.covered === true}
        failure={InternalFailure.Screen}
        triedAgain={triedAgain}
        offersHomePage={this.props.onHomePage !== undefined}
        onWay={(way) => {
          this.goOn(way)
        }}
      />
    )
  }
}
