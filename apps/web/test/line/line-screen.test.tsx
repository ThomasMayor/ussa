import {
  ApiErrorCode,
  BoardScreenState,
  type Departure,
  type NearbyBoard,
  Reach,
  TransportMode,
} from '@nearby-departures/core'
import { cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { LineScreen, type LineScreenProps } from '../../src/line/line-screen.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { belAir, minute, now, station, viewOf } from '../support/board-screen-fixtures.ts'
import { failureContextOf, heardNext, statusBanner } from '../support/board-states.ts'
import { failed } from '../support/failure-contexts.ts'
import { attributionLinkName } from '../support/attribution.ts'

const second = 1000
const cornavin = {
  id: 'ch:1:sloid:87057',
  name: 'Genève, gare Cornavin',
  latitude: 46.2097,
  longitude: 6.1425,
  modes: [TransportMode.Tram],
  distanceMeters: 300,
  walkingDistanceMeters: 370,
}
const tram14: Omit<LineScreenProps['line'], 'stopIds'> = {
  pairs: ['ojp:91014:D|R'],
  title: 'Bernex-Vailly',
  titleDestinationId: 'test:Bernex-Vailly',
  mode: TransportMode.Tram,
  lineCode: '14',
}

function tram(minutes: number, overrides: Partial<Departure> = {}): Departure {
  const at = new Date(now + minutes * minute).toISOString()

  return {
    destinationId: 'test:Bernex-Vailly',
    stopId: belAir.id,
    platform: 'B',
    lineId: 'ojp:91014:D',
    directionId: 'R',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'Bernex-Vailly',
    timetabledAt: at,
    estimatedAt: at,
    cancelled: false,
    extraTrip: false,
    tripId: `tram-${String(minutes)}-${overrides.stopId ?? belAir.id}`,
    situationIds: [],
    ...overrides,
  }
}

const lineBoard: NearbyBoard = {
  generatedAt: new Date(now).toISOString(),
  stops: [belAir, cornavin, station],
  departures: [
    tram(-2),
    tram(0.2),
    tram(4, { stopId: cornavin.id, platform: 'C' }),
    tram(9, { destination: 'P+R Bernex', destinationId: 'test:P+R Bernex' }),
    tram(12, { cancelled: true }),
    tram(15, { estimatedAt: new Date(now + 17 * minute).toISOString() }),
    tram(20, { lineId: 'ojp:91012:D', lineCode: '12', destination: 'Moillesulaz' }),
  ],
  hiddenModes: [],
  partialStopIds: [],
}

function renderLine(overrides: Partial<LineScreenProps> = {}) {
  const onBack = vi.fn<() => void>()
  const props: LineScreenProps = {
    view: viewOf({ board: lineBoard }),
    line: { ...tram14, stopIds: [belAir.id, cornavin.id] },
    reach: Reach.FromRider,
    arrival: ArrivalKind.Opened,
    returnTo: undefined,
    boardKey: 'nearby',
    heardReasons: undefined,
    onBack,
    ...overrides,
  }
  const rendered = renderAnnounced(<LineScreen {...props} />)

  return { onBack, props, rendered }
}

function lineRows(): HTMLElement[] {
  return within(screen.getByRole('list', { name: t('board.departures') })).getAllByRole('listitem')
}

function rowText(row: HTMLElement | undefined): string {
  return row?.textContent ?? ''
}

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the line screen (FR-016 to FR-018, AS-4.1 to AS-4.4, design evaluation rules 38 to 40)', () => {
  it('shows the attribution with a link that opens like the links of À propos (004 T075b, FR-008)', () => {
    renderLine()
    const link = screen.getByRole('link', { name: attributionLinkName })

    expect(link.getAttribute('href')).toBe('https://opentransportdata.swiss')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('names the direction in its heading, takes the focus there, and names the line and the freshness below it', () => {
    renderLine()
    const heading = screen.getByRole('heading', { level: 1 })

    expect(heading.textContent).toContain(t('line.title', { destination: 'Bernex-Vailly' }))
    expect(document.activeElement).toBe(heading)
    expect(
      screen.getByRole('button', {
        name: t('board.refresh', { status: t('line.sub', { mode: 'Tram', line: '14', status: t('board.live') }) }),
      }),
    ).toBeDefined()
  })

  it('lists every departure of the row at both its stops, one per row, in one time order, the stop first', () => {
    renderLine()
    const shown = lineRows()

    expect(shown).toHaveLength(6)
    expect(rowText(shown[0])).toMatch(/^Bel-Air.*quai\u00A0B.*20\u00A0m/)
    expect(rowText(shown[2])).toMatch(/^gare Cornavin.*quai\u00A0C.*370\u00A0m/)
    expect(shown.map((row) => row.querySelector('time')?.getAttribute('datetime') ?? 'departed')).toEqual([
      'departed',
      new Date(now + 0.2 * minute).toISOString(),
      new Date(now + 4 * minute).toISOString(),
      new Date(now + 9 * minute).toISOString(),
      new Date(now + 12 * minute).toISOString(),
      new Date(now + 17 * minute).toISOString(),
    ])
  })

  it('shows a destination only when it differs from the title, with its arrow', () => {
    renderLine()
    const shown = lineRows()

    expect(rowText(shown[3])).toContain(t('line.destination', { destination: 'P+R Bernex' }))
    expect(rowText(shown[2])).not.toContain('→')
  })

  it('gives every row a spoken label with its time and its cue: departed, real time, deviation, cancelled, too late', () => {
    renderLine()
    const spoken = lineRows().map((row) => row.querySelector('.line-row-times .visually-hidden')?.textContent ?? '')

    expect(spoken[0]).toContain(t('time.departedAgo', { n: 2 }))
    expect(spoken[1]).toContain(t('departure.tooLate'))
    expect(spoken[2]).toContain(t('departure.realTime'))
    expect(spoken[2]).toContain(t('departure.tooLate'))
    expect(spoken[3]).toContain(t('departure.next'))
    expect(spoken[4]).toContain(t('departure.cancelled'))
    expect(spoken[5]).toContain(t('departure.minutesLate', { n: 2 }))
  })

  it('tones the departed and too-late rows, never a cancelled one', () => {
    renderLine()
    const shown = lineRows()

    expect(shown[0]?.classList.contains('line-row-toned')).toBe(true)
    expect(shown[1]?.classList.contains('line-row-toned')).toBe(true)
    expect(shown[4]?.classList.contains('line-row-toned')).toBe(false)
  })

  it('judges no walk from a stop board: no too-late cue and no distance', () => {
    const stopBoard = { ...lineBoard, stops: [{ ...belAir, walkingDistanceMeters: undefined }] }
    renderLine({
      view: viewOf({ board: stopBoard }),
      line: { ...tram14, stopIds: [belAir.id] },
      reach: Reach.NotJudged,
    })

    expect(lineRows()).toHaveLength(5)
    expect(screen.queryByText(t('departure.tooLate'), { exact: false })).toBeNull()
    expect(rowText(lineRows()[1])).not.toContain('\u00A0m')
  })

  it('says that no later departure is in the hour on a live board, and not on a board kept offline', () => {
    renderLine()
    expect(screen.getByText(t('line.end'))).toBeDefined()
    cleanup()

    renderLine({
      view: viewOf({
        board: { ...lineBoard, generatedAt: new Date(now - 10 * minute).toISOString() },
        screenState: BoardScreenState.Offline,
        failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline: false }),
      }),
    })
    expect(screen.queryByText(t('line.end'))).toBeNull()
    expect(statusBanner()?.textContent).toContain(t('board.banner.offline', { age: t('age.minutes', { n: 10 }) }))
  })

  it('says it only when every stop of the screen covers the hour, on a live board (owner decision of 2026-12-01)', () => {
    renderLine({ view: viewOf({ board: { ...lineBoard, partialStopIds: [cornavin.id] } }) })
    expect(screen.queryByText(t('line.end'))).toBeNull()
    cleanup()

    const withoutCoverage: NearbyBoard = {
      generatedAt: lineBoard.generatedAt,
      stops: lineBoard.stops,
      departures: lineBoard.departures,
      hiddenModes: [],
    }
    renderLine({ view: viewOf({ board: withoutCoverage }) })
    expect(screen.queryByText(t('line.end'))).toBeNull()
    cleanup()

    renderLine({
      view: viewOf({ board: { ...lineBoard, partialStopIds: [cornavin.id] } }),
      line: { ...tram14, stopIds: [belAir.id] },
    })
    expect(screen.getByText(t('line.end'))).toBeDefined()
    cleanup()

    vi.useFakeTimers({ now: now + 3 * minute })
    renderLine({ view: viewOf({ board: lineBoard, screenState: BoardScreenState.Stale, now: now + 3 * minute }) })
    expect(screen.queryByText(t('line.end'))).toBeNull()
  })

  it('shows the loading card, never « no departure left », while its board is being asked again', () => {
    renderLine({ view: viewOf({ board: undefined, screenState: BoardScreenState.Loading }) })

    expect(screen.queryByText(t('state.lineEmpty.title'))).toBeNull()
    expect(screen.getByText(t('state.loading.title'))).toBeDefined()
  })

  it('shows the failure card with a retry when the board failed without an answer, or lost the line offline', () => {
    const refresh = vi.fn<() => void>()
    renderLine({
      view: viewOf({
        board: undefined,
        screenState: BoardScreenState.Offline,
        failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline: false }),
        refresh,
      }),
    })

    expect(screen.getByText(t('state.offline.title'))).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: t('state.action.retry') }))
    expect(refresh).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: t('state.action.backToBoard') })).toBeDefined()
    cleanup()

    renderLine({
      view: viewOf({
        board: { ...lineBoard, departures: lineBoard.departures.slice(-1) },
        screenState: BoardScreenState.Offline,
        failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline: false }),
      }),
    })
    expect(screen.queryByText(t('state.lineEmpty.title'))).toBeNull()
    expect(screen.getByText(t('state.offline.title'))).toBeDefined()
  })

  it('shows the card of a stop gone from the list', () => {
    renderLine({ view: viewOf({ board: undefined, screenState: BoardScreenState.StopNotFound }) })

    expect(screen.getByText(t('state.stopNotFound.title'))).toBeDefined()
  })

  it('shows no distance around a place, though its stops carry one (rule 38)', () => {
    renderLine({ reach: Reach.NotJudged })

    expect(rowText(lineRows()[0])).not.toContain('20\u00A0m')
  })

  it('says « données anciennes » past 2 minutes, never « en direct »', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    renderLine({ view: viewOf({ board: lineBoard, screenState: BoardScreenState.Stale, now: now + 3 * minute }) })

    expect(screen.queryByText(new RegExp(t('board.live')))).toBeNull()
    expect(
      screen.getByRole('button', {
        name: new RegExp(t('board.staleAgo', { age: t('age.minutes', { n: 3 }) })),
      }),
    ).toBeDefined()
  })

  it('asks nothing when it opens, and refreshes the board when its status is tapped', () => {
    const refresh = vi.fn<() => void>()
    renderLine({ view: viewOf({ board: lineBoard, refresh }) })

    expect(refresh).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('board.live')) }))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('has the menu control as the last control of its header, after a back control', () => {
    const { onBack } = renderLine()
    const controls = within(screen.getByRole('banner')).getAllByRole('button')

    expect(controls.at(-1)?.getAttribute('aria-label')).toBe(t('menu.open'))
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('keeps its heading and says no departure is left when a refresh takes the line away', () => {
    const { props, rendered } = renderLine()
    rendered.rerender(
      <LineScreen
        {...props}
        view={viewOf({
          board: { ...lineBoard, departures: lineBoard.departures.slice(-1) },
          answerNumber: 1,
        })}
      />,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Bernex-Vailly')
    expect(screen.getByText(t('state.lineEmpty.title'))).toBeDefined()
    expect(screen.getByText(t('state.lineEmpty.text'))).toBeDefined()
    expect(screen.getByRole('banner').querySelector('.line-badge')).not.toBeNull()
  })

  it('says « à cet arrêt » when its scope is one stop, and goes back to the board from its card', () => {
    const { onBack } = renderLine({
      view: viewOf({ board: { ...lineBoard, departures: [] } }),
      line: { ...tram14, stopIds: [belAir.id] },
    })

    expect(screen.getByText(t('state.lineEmpty.textOneStop'))).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: t('state.action.backToBoard') }))
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('says no departure is left at its stops when the line runs only elsewhere on the board', () => {
    renderLine({
      view: viewOf({ board: { ...lineBoard, departures: [tram(4, { stopId: cornavin.id })] } }),
      line: { ...tram14, stopIds: [belAir.id] },
    })

    expect(screen.getByText(t('state.lineEmpty.title'))).toBeDefined()
    expect(screen.queryByRole('list', { name: t('board.departures') })).toBeNull()
  })

  it('names the place it is around in a strip under its header (rule 21)', () => {
    renderLine({ placeName: 'Maison', reach: Reach.NotJudged })

    expect(screen.getByText(t('line.aroundPlace', { name: 'Maison' }))).toBeDefined()
  })

  it('shows and says that the chosen place was dropped while it was shown, until the next tap (review G I1)', async () => {
    const onSeen = vi.fn<() => void>()
    const { props, rendered } = renderLine({ placeName: 'Lieu choisi', reach: Reach.NotJudged, boardKey: 'place' })
    await heardNext()

    rendered.rerender(
      <LineScreen
        {...props}
        view={viewOf({ screenState: BoardScreenState.Locating, board: undefined })}
        placeName={undefined}
        reach={Reach.FromRider}
        boardKey="nearby"
        placeDropNotice={{ shown: true, onSeen }}
      />,
    )

    expect(await heardNext()).toBe('Lieu choisi abandonné. Départs autour de vous.')
    expect(screen.getByText(t('place.dropped'))).toBeDefined()
    expect(screen.queryByText(t('line.aroundPlace', { name: 'Lieu choisi' }))).toBeNull()
    expect(onSeen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: t('state.action.backToBoard') }))
    expect(onSeen).toHaveBeenCalledTimes(1)
  })

  it('shows no dropped place when none was, and says none', async () => {
    renderLine()

    expect(await heardNext()).not.toContain('abandonné')
    expect(screen.queryByText(t('place.dropped'))).toBeNull()
  })

  it('shows the failure banner of the board, with its retry', () => {
    const refresh = vi.fn<() => void>()
    renderLine({
      view: viewOf({
        board: lineBoard,
        screenState: BoardScreenState.ProviderUnavailable,
        failureContext: failureContextOf(BoardScreenState.ProviderUnavailable, {
          code: ApiErrorCode.ProviderUnavailable,
        }),
        refresh,
        now: now + 30 * second,
      }),
    })

    expect(statusBanner()?.textContent).toContain(t('board.banner.providerDownRecent'))
  })
})

describe('the line screen of an app the server refuses (006 FR-001)', () => {
  it('offers the activation field right under the card, in place of the way back of the other cards', () => {
    renderLine({
      view: viewOf({
        screenState: BoardScreenState.NotActivated,
        board: undefined,
        failureContext: failed(BoardScreenState.NotActivated),
      }),
    })

    expect(screen.getByRole('heading', { level: 2, name: t('state.notActivated.refused.title') })).toBeDefined()
    expect(screen.getByLabelText(t('activation.field.label'))).toBeDefined()
    expect(screen.queryByRole('button', { name: t('state.action.backToBoard') })).toBeNull()
    expect(screen.getByRole('button', { name: t('board.back') })).toBeDefined()
  })
})
