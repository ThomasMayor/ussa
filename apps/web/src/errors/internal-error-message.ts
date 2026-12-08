import { never } from '@nearby-departures/core'
import { t } from '../i18n/t.ts'
import { StateIcon, type StateMessage, StateTone } from '../states/state-copy.ts'
import { InternalFailure } from './internal-failure.ts'

function wordsOf(failure: InternalFailure, triedAgain: boolean): Pick<StateMessage, 'title' | 'text'> {
  const app = t('app.name')

  switch (failure) {
    case InternalFailure.Screen:
      return {
        title: t('state.internalError.title', { app }),
        text: triedAgain ? t('state.internalError.again.text') : t('state.internalError.text'),
      }
    case InternalFailure.App:
      return { title: t('state.internalError.title', { app }), text: t('state.internalError.start.text') }
    case InternalFailure.Start:
      return { title: t('state.internalError.start.title', { app }), text: t('state.internalError.start.text') }
    default:
      return never(failure)
  }
}

export function internalErrorMessage(failure: InternalFailure, triedAgain: boolean): StateMessage {
  return { icon: StateIcon.Warn, tone: StateTone.Warn, showsTheCloud: true, ...wordsOf(failure, triedAgain) }
}
