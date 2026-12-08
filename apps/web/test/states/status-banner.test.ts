import { ApiErrorCode, BoardScreenState } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { ApiOutcome, type FailureScreenState } from '../../src/api/api-client.ts'
import { t } from '../../src/i18n/t.ts'
import type { FailureContext } from '../../src/states/state-copy.ts'
import { StateIcon } from '../../src/states/state-copy.ts'
import { BannerTone, bannerOf } from '../../src/states/status-banner.ts'

const failedAt = Date.parse('2026-11-19T07:42:10+01:00')
const age = t('age.minutes', { n: 2 })

function context(
  state: FailureScreenState,
  extra: Partial<FailureContext['failure']> = {},
  deviceOnline = true,
): FailureContext {
  return { failure: { outcome: ApiOutcome.Failed, state, ...extra }, failedAt, deviceOnline }
}

describe('bannerOf: board.banner.<reason> (FR-023, handoff §4, decision 16: failures retry, quota does not)', () => {
  it('shows no banner on a live board', () => {
    expect(bannerOf(BoardScreenState.Live, undefined, age)).toBeUndefined()
  })

  it('asks to pull a stale board', () => {
    expect(bannerOf(BoardScreenState.Stale, undefined, age)).toEqual({
      tone: BannerTone.Sand,
      icon: StateIcon.Clock,
      text: t('board.banner.stale'),
      retries: false,
    })
  })

  it('says the device is offline, with the age of the board', () => {
    expect(bannerOf(BoardScreenState.Offline, context(BoardScreenState.Offline, {}, false), age)).toEqual({
      tone: BannerTone.Sand,
      icon: StateIcon.Offline,
      text: t('board.banner.offline', { age }),
      retries: true,
    })
  })

  it('says our server is unreachable when the device is online, with the age of the board', () => {
    expect(bannerOf(BoardScreenState.Offline, context(BoardScreenState.Offline), age)).toEqual({
      tone: BannerTone.Warn,
      icon: StateIcon.Warn,
      text: "serveur injoignable · tableau d'il y a 2 min",
      retries: true,
    })
  })

  it('says the timetable source is down, with the age of the board', () => {
    expect(bannerOf(BoardScreenState.ProviderUnavailable, context(BoardScreenState.ProviderUnavailable), age)).toEqual({
      tone: BannerTone.Warn,
      icon: StateIcon.Warn,
      text: "source des horaires en panne · tableau d'il y a 2 min",
      retries: true,
    })
  })

  it('says when the data budget is available again, in Swiss time', () => {
    const quota = context(BoardScreenState.QuotaReached, { code: ApiErrorCode.QuotaReached, retryAfterSeconds: 900 })
    expect(bannerOf(BoardScreenState.QuotaReached, quota, age)).toEqual({
      tone: BannerTone.Sand,
      icon: StateIcon.Clock,
      text: 'quota atteint · disponible à nouveau vers 07:57',
      retries: false,
    })
  })

  it('says our server has a problem, or that the stop list is loading, each with the age of the board', () => {
    expect(bannerOf(BoardScreenState.ServerError, context(BoardScreenState.ServerError), age)).toEqual({
      tone: BannerTone.Warn,
      icon: StateIcon.Warn,
      text: "problème de notre serveur · tableau d'il y a 2 min",
      retries: true,
    })

    const loading = context(BoardScreenState.ServerError, { code: ApiErrorCode.StopIndexUnavailable })
    expect(bannerOf(BoardScreenState.ServerError, loading, age)).toEqual({
      tone: BannerTone.Quiet,
      icon: StateIcon.Clock,
      text: "liste des arrêts en chargement · tableau d'il y a 2 min",
      retries: true,
    })
  })

  it('says quietly that it locates or loads over the kept board, with board.banner.locating and loading', () => {
    expect(bannerOf(BoardScreenState.Locating, undefined, age)).toEqual({
      tone: BannerTone.Quiet,
      icon: StateIcon.AroundMe,
      text: t('board.banner.locating'),
      retries: false,
    })
    expect(bannerOf(BoardScreenState.Loading, undefined, age)).toEqual({
      tone: BannerTone.Quiet,
      icon: StateIcon.Live,
      text: t('board.banner.loading'),
      retries: false,
    })
    expect([t('board.banner.locating'), t('board.banner.loading')]).toEqual([
      'localisation…',
      'chargement des départs…',
    ])
  })

  it('leaves the age out of every failure banner while the board is at most 2 min old (spec session 2026-11-23)', () => {
    const recent = undefined
    const texts = [
      bannerOf(BoardScreenState.Offline, context(BoardScreenState.Offline, {}, false), recent)?.text,
      bannerOf(BoardScreenState.Offline, context(BoardScreenState.Offline), recent)?.text,
      bannerOf(BoardScreenState.ProviderUnavailable, context(BoardScreenState.ProviderUnavailable), recent)?.text,
      bannerOf(BoardScreenState.ServerError, context(BoardScreenState.ServerError), recent)?.text,
      bannerOf(
        BoardScreenState.ServerError,
        context(BoardScreenState.ServerError, { code: ApiErrorCode.StopIndexUnavailable }),
        recent,
      )?.text,
    ]

    expect(texts).toEqual([
      'hors ligne',
      'serveur injoignable',
      'source des horaires en panne',
      'problème de notre serveur',
      'liste des arrêts en chargement',
    ])
  })

  it('keeps the tone, icon and retry of a failure banner without its age', () => {
    expect(bannerOf(BoardScreenState.Offline, context(BoardScreenState.Offline, {}, false), undefined)).toEqual({
      tone: BannerTone.Sand,
      icon: StateIcon.Offline,
      text: t('board.banner.offlineRecent'),
      retries: true,
    })
    expect(bannerOf(BoardScreenState.ServerError, context(BoardScreenState.ServerError), undefined)).toEqual({
      tone: BannerTone.Warn,
      icon: StateIcon.Warn,
      text: t('board.banner.serverErrorRecent'),
      retries: true,
    })
  })

  it.each([
    BoardScreenState.NotActivated,
    BoardScreenState.LocationDenied,
    BoardScreenState.NoPositionFix,
    BoardScreenState.NoStopNearby,
    BoardScreenState.EmptyBoard,
    BoardScreenState.StopNotFound,
  ])('has no banner for %s, which shows its own screen', (state) => {
    expect(bannerOf(state, undefined, age)).toBeUndefined()
  })
})
