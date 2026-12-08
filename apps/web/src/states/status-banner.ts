import { ApiErrorCode, BoardScreenState, never } from '@nearby-departures/core'
import type { TranslationKey } from '../i18n/fr.ts'
import { t } from '../i18n/t.ts'
import { availableAgainAt, type FailureContext, StateIcon } from './state-copy.ts'

export enum BannerTone {
  Quiet = 'Quiet',
  Sand = 'Sand',
  Warn = 'Warn',
}

export interface Banner {
  tone: BannerTone
  icon: StateIcon
  text: string
  retries: boolean
}

export function loadingBanner(): Banner {
  return { tone: BannerTone.Quiet, icon: StateIcon.Live, text: t('board.banner.loading'), retries: false }
}

const recentTextKeyOf = {
  'board.banner.offline': 'board.banner.offlineRecent',
  'board.banner.serverUnreachable': 'board.banner.serverUnreachableRecent',
  'board.banner.providerDown': 'board.banner.providerDownRecent',
  'board.banner.serverError': 'board.banner.serverErrorRecent',
  'board.banner.stopIndexLoading': 'board.banner.stopIndexLoadingRecent',
} satisfies Partial<Record<TranslationKey, TranslationKey>>

type AgedTextKey = keyof typeof recentTextKeyOf

function withBoardAge(agedKey: AgedTextKey, age: string | undefined): string {
  if (age === undefined) {
    return t(recentTextKeyOf[agedKey])
  }

  return t(agedKey, { age })
}

function offlineBanner(context: FailureContext | undefined, age: string | undefined): Banner {
  if (context?.deviceOnline === false) {
    return {
      tone: BannerTone.Sand,
      icon: StateIcon.Offline,
      text: withBoardAge('board.banner.offline', age),
      retries: true,
    }
  }

  return {
    tone: BannerTone.Warn,
    icon: StateIcon.Warn,
    text: withBoardAge('board.banner.serverUnreachable', age),
    retries: true,
  }
}

function serverErrorBanner(context: FailureContext | undefined, age: string | undefined): Banner {
  if (context?.failure.code === ApiErrorCode.StopIndexUnavailable) {
    return {
      tone: BannerTone.Quiet,
      icon: StateIcon.Clock,
      text: withBoardAge('board.banner.stopIndexLoading', age),
      retries: true,
    }
  }

  return {
    tone: BannerTone.Warn,
    icon: StateIcon.Warn,
    text: withBoardAge('board.banner.serverError', age),
    retries: true,
  }
}

export function bannerOf(
  state: BoardScreenState,
  context: FailureContext | undefined,
  age: string | undefined,
): Banner | undefined {
  switch (state) {
    case BoardScreenState.Live:
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.StopNotFound:
      return undefined
    case BoardScreenState.Locating:
      return { tone: BannerTone.Quiet, icon: StateIcon.AroundMe, text: t('board.banner.locating'), retries: false }
    case BoardScreenState.Loading:
      return loadingBanner()
    case BoardScreenState.Stale:
      return { tone: BannerTone.Sand, icon: StateIcon.Clock, text: t('board.banner.stale'), retries: false }
    case BoardScreenState.Offline:
      return offlineBanner(context, age)
    case BoardScreenState.ProviderUnavailable:
      return {
        tone: BannerTone.Warn,
        icon: StateIcon.Warn,
        text: withBoardAge('board.banner.providerDown', age),
        retries: true,
      }
    case BoardScreenState.QuotaReached:
      return {
        tone: BannerTone.Sand,
        icon: StateIcon.Clock,
        text: t('board.banner.quota', { time: availableAgainAt(context) }),
        retries: false,
      }
    case BoardScreenState.ServerError:
      return serverErrorBanner(context, age)
    default:
      return never(state)
  }
}
