import { never } from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { BrandHeader } from '../board/board-header.tsx'
import { t } from '../i18n/t.ts'
import { StateIconImage } from '../ui/icons.tsx'
import { DrawingPlace, InternalErrorDrawing } from '../errors/internal-error-drawing.tsx'
import { LoadingSteps } from './loading-steps.tsx'
import { RadiusRings, RingsPlace } from './radius-rings.tsx'
import { type StateMessage, StateTone } from './state-copy.ts'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'
import { outOfReach } from '../ui/out-of-reach.ts'

export interface StateAction {
  label: string
  primary: boolean
  onClick: () => void
  opensSearch?: boolean
  mapControl?: boolean
}

export function retryAction(onRetry: () => void): StateAction {
  return { label: t('state.action.retry'), primary: true, onClick: onRetry }
}

interface StateCardProps {
  message: StateMessage
  titledByHeader?: boolean
  actions?: readonly StateAction[]
  children?: ComponentChildren
}

function cardClass(tone: StateTone): string {
  switch (tone) {
    case StateTone.Brand:
      return 'state-card state-tone-brand'
    case StateTone.Quiet:
      return 'state-card state-tone-quiet'
    case StateTone.Sand:
      return 'state-card state-tone-sand'
    case StateTone.Warn:
      return 'state-card state-tone-warn'
    default:
      return never(tone)
  }
}

const placeholderRows = 4

function LoadingPlaceholders() {
  return (
    <div className="loading-placeholders" aria-hidden="true">
      {Array.from({ length: placeholderRows }, (_row, index) => (
        <div key={index} className="loading-placeholder">
          <span className="loading-placeholder-badge" />
          <span className="loading-placeholder-text" />
          <span className="loading-placeholder-time" />
        </div>
      ))}
    </div>
  )
}

function StateTitle({ title, titledByHeader }: { title: string; titledByHeader: boolean }) {
  if (titledByHeader) {
    return (
      <h2 className="state-title" tabIndex={-1} {...focusMarkOf(FocusMark.Title)}>
        {title}
      </h2>
    )
  }

  return (
    <h1 className="state-title" tabIndex={-1} {...focusMarkOf(FocusMark.Title)}>
      {title}
    </h1>
  )
}

export function StateCard({ message, titledByHeader = false, actions = [], children }: StateCardProps) {
  const leadMark = componentMarkOf(ComponentMark.BoardLead)

  return (
    <section className="state-message" {...componentMarkOf(ComponentMark.BoardBody)}>
      <div className={cardClass(message.tone)} {...(actions.length === 0 ? leadMark : {})}>
        <div className="state-head">
          <span className="state-icon-disc" aria-hidden="true">
            <StateIconImage icon={message.icon} size={24} className="state-icon" />
          </span>
          <StateTitle title={message.title} titledByHeader={titledByHeader} />
        </div>
        {message.searchedRadius === undefined ? null : (
          <RadiusRings searched={message.searchedRadius} place={RingsPlace.InCard} />
        )}
        {message.showsTheCloud === true ? <InternalErrorDrawing place={DrawingPlace.InCard} /> : null}
        {message.currentStep === undefined ? null : <LoadingSteps current={message.currentStep} />}
        <p className="state-text">{message.text}</p>
        {message.more === undefined ? null : <p className="state-more">{message.more}</p>}
      </div>
      <div className="state-ways">
        {actions.length === 0 ? null : (
          <div className="state-actions" {...leadMark}>
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                className={action.primary ? 'state-action state-action-primary' : 'state-action'}
                {...(action.opensSearch === true ? focusMarkOf(FocusMark.StateSearch) : {})}
                {...(action.mapControl === true ? outOfReach : {})}
                onClick={action.onClick}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
        {children}
        {message.searchedRadius === undefined ? null : (
          <RadiusRings searched={message.searchedRadius} place={RingsPlace.AfterActions} />
        )}
        {message.showsTheCloud === true ? <InternalErrorDrawing place={DrawingPlace.AfterActions} /> : null}
        {message.showsPlaceholders === true ? <LoadingPlaceholders /> : null}
      </div>
    </section>
  )
}

export function StateMessageScreen({ message, children }: { message: StateMessage; children?: ComponentChildren }) {
  return (
    <main className="board" {...componentMarkOf(ComponentMark.Screen)}>
      <BrandHeader />
      <StateCard message={message}>{children}</StateCard>
    </main>
  )
}
