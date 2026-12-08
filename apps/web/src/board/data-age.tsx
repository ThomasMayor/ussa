import { BoardScreenState, dataAgeMilliseconds, isStaleData, never } from '@nearby-departures/core'
import { t } from '../i18n/t.ts'

const minute = 60_000
const hour = 60 * minute
const day = 24 * hour

export function ageText(ageMilliseconds: number): string {
  if (ageMilliseconds < hour) {
    return t('age.minutes', { n: Math.floor(ageMilliseconds / minute) })
  }

  if (ageMilliseconds < day) {
    return t('age.hours', { n: Math.floor(ageMilliseconds / hour) })
  }

  return t('age.days', { n: Math.floor(ageMilliseconds / day) })
}

export function shownAgeOf(generatedAt: string, now: number): string | undefined {
  return isStaleData(generatedAt, now) ? ageText(dataAgeMilliseconds(generatedAt, now)) : undefined
}

function isFreshState(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.Live:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.NoStopNearby:
      return true
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Stale:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

export enum DataAgeKind {
  Live = 'Live',
  UpToDate = 'UpToDate',
  Old = 'Old',
}

export type DataAgeReading =
  { kind: DataAgeKind.Live } | { kind: DataAgeKind.UpToDate } | { kind: DataAgeKind.Old; age: string }

export function dataAgeReadingOf(generatedAt: string, now: number, state: BoardScreenState): DataAgeReading {
  const age = shownAgeOf(generatedAt, now)
  if (age !== undefined) {
    return { kind: DataAgeKind.Old, age }
  }

  return { kind: isFreshState(state) ? DataAgeKind.Live : DataAgeKind.UpToDate }
}

export function dataAgeStatus(reading: DataAgeReading): string {
  switch (reading.kind) {
    case DataAgeKind.Live:
      return t('board.live')
    case DataAgeKind.UpToDate:
      return t('board.upToDate')
    case DataAgeKind.Old:
      return t('board.staleAgo', { age: reading.age })
    default:
      return never(reading)
  }
}

interface AgeLines {
  top: string | undefined
  main: string
}

function ageLinesOf(reading: DataAgeReading): AgeLines {
  switch (reading.kind) {
    case DataAgeKind.Live:
      return { top: undefined, main: t('board.live') }
    case DataAgeKind.UpToDate:
      return { top: undefined, main: t('board.upToDate') }
    case DataAgeKind.Old:
      return { top: t('board.staleShort'), main: t('board.ago', { age: reading.age }) }
    default:
      return never(reading)
  }
}

interface DataAgeProps {
  generatedAt: string
  now: number
  state: BoardScreenState
  onRefresh: () => void
}

export function dataAgeClassOf(reading: DataAgeReading): string {
  return reading.kind === DataAgeKind.Old ? 'data-age data-age-old' : 'data-age'
}

export function DataAgeFace({ reading }: { reading: DataAgeReading }) {
  const lines = ageLinesOf(reading)

  return (
    <span className="data-age-lines">
      {lines.top === undefined ? null : (
        <>
          <span className="data-age-top">{lines.top}</span>{' '}
        </>
      )}
      <span className="data-age-main">{lines.main}</span>
    </span>
  )
}

export function DataAge({ generatedAt, now, state, onRefresh }: DataAgeProps) {
  const reading = dataAgeReadingOf(generatedAt, now, state)

  return (
    <button
      type="button"
      className={dataAgeClassOf(reading)}
      aria-label={t('board.refresh', { status: dataAgeStatus(reading) })}
      onClick={onRefresh}
    >
      <DataAgeFace reading={reading} />
    </button>
  )
}
