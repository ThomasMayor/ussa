import { ApiErrorCode, BoardScreenState, defaultClientStore, favouriteOf, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReturnTargetKind, StartScreenWay } from '../../src/app/use-screen-history.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { t } from '../../src/i18n/t.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { memoryClientStorage } from '../support/client-storage.ts'
import { renderWithFavourites } from '../support/favourites.tsx'
import { failureContextOf, stateCard } from '../support/board-states.ts'
import { board, minute, nearbyChrome, now, stopChrome, viewOf } from '../support/board-screen-fixtures.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'

const stylesheets = import.meta.glob<string>('../../src/styles/header.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const second = 1000
const searchName = t('search.placeholder')

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function header(): HTMLElement {
  const found = document.querySelector<HTMLElement>('.board-header')
  if (found === null) {
    throw new Error('No board header')
  }

  return found
}

describe('nearby header (Round 3, Header, large text and targets)', () => {
  it('keeps one DOM order, house, data age, view switch, search, menu, which is the keyboard order (WCAG 2.4.3, 002 rule 9)', () => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)

    expect([...header().querySelectorAll('button')]).toEqual([
      screen.getByRole('button', { name: t('start.title') }),
      screen.getByRole('button', { name: t('board.refresh', { status: t('board.live') }) }),
      screen.getByRole('button', { name: t('board.view.byLine') }),
      screen.getByRole('button', { name: t('board.view.byStop') }),
      screen.getByRole('button', { name: searchName }),
      screen.getByRole('button', { name: t('menu.open') }),
    ])
    expect(header().lastElementChild).toBe(screen.getByRole('button', { name: t('menu.open') }))
    expect(header().contains(screen.getByRole('group', { name: t('board.view') }))).toBe(true)
  })

  it('opens the search from the header, and says where to come back to', () => {
    const chrome = nearbyChrome()
    renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)

    fireEvent.click(within(header()).getByRole('button', { name: searchName }))

    expect(chrome.onSearch).toHaveBeenCalledExactlyOnceWith({ kind: ReturnTargetKind.HeaderSearch })
  })

  it.each([
    ['the position is refused', viewOf({ screenState: BoardScreenState.LocationDenied, board: undefined })],
    ['no position is found', viewOf({ screenState: BoardScreenState.NoPositionFix, board: undefined })],
    [
      'no stop is nearby',
      viewOf({ screenState: BoardScreenState.NoStopNearby, board: { ...board, stops: [], departures: [] } }),
    ],
    ['the board is empty', viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })],
    [
      'the timetable source is down',
      viewOf({
        screenState: BoardScreenState.ProviderUnavailable,
        board: undefined,
        failureContext: failureContextOf(BoardScreenState.ProviderUnavailable),
      }),
    ],
  ])('leaves the header search out when %s, as the card offers it, so it is never shown twice', (_case, view) => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)

    expect(screen.getAllByRole('button', { name: searchName })).toEqual([
      within(stateCard()).getByRole('button', { name: searchName }),
    ])
  })

  it.each([
    ['locating', viewOf({ screenState: BoardScreenState.Locating, board: undefined })],
    ['loading', viewOf({ screenState: BoardScreenState.Loading, board: undefined })],
    [
      'quota reached',
      viewOf({
        screenState: BoardScreenState.QuotaReached,
        board: undefined,
        failureContext: failureContextOf(BoardScreenState.QuotaReached, { code: ApiErrorCode.QuotaReached }),
      }),
    ],
  ])('keeps the header search beside the brand header while %s, with no board yet', (_case, view) => {
    const chrome = nearbyChrome()
    renderAnnounced(<BoardScreen chrome={chrome} view={view} />)
    const brand = document.querySelector<HTMLElement>('.brand-header')

    expect(brand?.textContent).toContain(t('app.name'))
    expect(screen.getAllByRole('button', { name: searchName })).toEqual([
      within(brand ?? document.body).getByRole('button', { name: searchName }),
    ])

    fireEvent.click(screen.getByRole('button', { name: searchName }))

    expect(chrome.onSearch).toHaveBeenCalledExactlyOnceWith({ kind: ReturnTargetKind.HeaderSearch })
  })

  it.each([
    ['offline', failureContextOf(BoardScreenState.Offline, { deviceOnline: false })],
    ['our server is unreachable', failureContextOf(BoardScreenState.Offline)],
    ['our server fails', failureContextOf(BoardScreenState.ServerError)],
    [
      'the stop list loads',
      failureContextOf(BoardScreenState.ServerError, { code: ApiErrorCode.StopIndexUnavailable }),
    ],
  ])('shows the brand header without the search when %s, with no board', (_case, failureContext) => {
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: failureContext.failure.state, board: undefined, failureContext })}
      />,
    )

    expect(document.querySelector('.brand-header')?.textContent).toContain(t('app.name'))
    expect(screen.queryByRole('button', { name: searchName })).toBeNull()
  })

  it('shows the brand header, not a data age, on a card that does not keep the board, even with a board restored', () => {
    renderAnnounced(
      <BoardScreen chrome={nearbyChrome()} view={viewOf({ screenState: BoardScreenState.LocationDenied })} />,
    )

    expect(document.querySelector('.brand-header')?.textContent).toContain(t('app.name'))
    expect(document.querySelector('.data-age')).toBeNull()
  })

  it('shows no search on the activation card reached mid-session, when the token is refused', () => {
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.NotActivated, board: undefined })}
      />,
    )

    expect(within(stateCard()).getByRole('heading', { name: t('state.notActivated.title') })).toBeDefined()
    expect(screen.queryByRole('button', { name: searchName })).toBeNull()
  })

  it('lays the notice text out as a block, so its own 1.3 line height sets the band and not the font text box (review cycle 28)', () => {
    const css = Object.values(stylesheets).join('\n')
    const textRule = /\.board-notice-text\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''

    expect(textRule).toMatch(/display:\s*block/)
    expect(textRule).toMatch(/line-height:\s*1\.3/)
  })

  it('keeps a 1 px gap of the track colour between the view-switch segments, so a segment ring never touches the cream fill (moved from T131)', () => {
    const css = Object.values(stylesheets).join('\n')
    const switchRule = /\.view-switch\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const selectedRule = /\.view-switch-option-selected\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''

    expect(switchRule).toMatch(/(^|;)\s*gap:\s*1px\s*(;|$)/)
    expect(switchRule).toMatch(/background:\s*var\(--track\)/)
    expect(selectedRule).toMatch(/background:\s*var\(--onband\)/)
  })
})

describe('stop header (decisions 17 and 37, Round 3, Stop title block)', () => {
  function refreshTarget(status: string): HTMLElement {
    return screen.getByRole('button', { name: t('board.refresh', { status }) })
  }

  function shownStatus(): string | undefined {
    return document.querySelector('.stop-title .stop-status')?.textContent
  }

  it('makes the title block the refresh target, named from its visible text (decision 17)', () => {
    vi.useFakeTimers({ now: now + 40 * second })
    const view = viewOf({ now: now + 40 * second })
    renderAnnounced(<BoardScreen chrome={stopChrome()} view={view} />)
    const status = t('board.stopSub', {
      locality: 'Genève',
      status: t('board.live'),
    })

    expect(refreshTarget(status).closest('.stop-title')).not.toBeNull()
    expect(shownStatus()).toBe(status)

    fireEvent.click(refreshTarget(status))

    expect(view.refresh).toHaveBeenCalledOnce()
  })

  it.each([
    ['live', 40 * second, BoardScreenState.Live, t('board.live')],
    ['recent failed', 40 * second, BoardScreenState.ProviderUnavailable, t('board.upToDate')],
    ['stale', 3 * minute, BoardScreenState.Stale, t('board.staleAgo', { age: t('age.minutes', { n: 3 }) })],
  ])(
    'says the freshness of a %s stop board in its title block, an age only when stale',
    (_case, age, screenState, ageStatus) => {
      vi.useFakeTimers({ now: now + age })
      renderAnnounced(<BoardScreen chrome={stopChrome()} view={viewOf({ screenState, now: now + age })} />)
      const status = t('board.stopSub', { locality: 'Genève', status: ageStatus })

      expect(refreshTarget(status).closest('.stop-title')).not.toBeNull()
      expect(shownStatus()).toBe(status)
    },
  )

  it('refreshes from the title block of an empty stop board too (owner, 2026-11-22)', () => {
    const view = viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })
    renderAnnounced(<BoardScreen chrome={stopChrome()} view={view} />)
    const status = t('board.stopSub', { locality: 'Genève', status: t('board.live') })

    expect(document.querySelector('.state-title')?.textContent).toBe(t('state.emptyStopBoard.title'))
    expect(shownStatus()).toBe(status)

    fireEvent.click(refreshTarget(status))

    expect(view.refresh).toHaveBeenCalledOnce()
  })

  it('gives the freshness alone for a stop without a locality', () => {
    renderAnnounced(<BoardScreen chrome={stopChrome('Annemasse')} view={viewOf({})} />)

    expect(refreshTarget(t('board.live'))).toBeDefined()
    expect(shownStatus()).toBe(t('board.live'))
  })

  it('keeps the title block inert when the stop is no longer in the list', () => {
    renderAnnounced(
      <BoardScreen
        chrome={stopChrome()}
        view={viewOf({ screenState: BoardScreenState.StopNotFound, board: undefined })}
      />,
    )
    const stopHeader = header()

    expect(stopHeader.textContent).toContain(
      t('board.stopSub', { locality: 'Genève', status: t('board.stopNotFoundShort') }),
    )
    expect(
      within(stopHeader)
        .queryAllByRole('button')
        .filter((button) => button.getAttribute('aria-label')?.endsWith(t('board.refresh', { status: '' })) === true),
    ).toEqual([])
  })

  it('keeps the title block inert while a picked stop first loads, neither showing nor naming "en direct"', () => {
    const view = viewOf({ screenState: BoardScreenState.Loading, board: undefined })
    renderAnnounced(<BoardScreen chrome={stopChrome()} view={view} />)
    const stopHeader = header()

    expect(stopHeader.textContent).toContain('Genève')
    expect(stopHeader.textContent).not.toContain(t('board.live'))
    expect(
      within(stopHeader)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([t('board.back'), t('favourites.toggle', { stop: 'Bel-Air' }), searchName, t('menu.open')])
  })

  it('carries the favourite control after the title block, before the search (FR-001, evaluation rule 9)', () => {
    renderWithFavourites(<BoardScreen chrome={stopChrome()} view={viewOf({})} />)
    const toggle = within(header()).getByRole('button', { name: t('favourites.toggle', { stop: 'Bel-Air' }) })

    expect(toggle.previousElementSibling?.classList.contains('stop-title')).toBe(true)
    expect(toggle.nextElementSibling).toBe(within(header()).getByRole('button', { name: searchName }))
  })

  it('marks the stop with the copy of its Stop entry, not removed from the list (FR-003a)', async () => {
    const chrome = {
      ...stopChrome('Genève, Plainpalais', 'ch:1:sloid:87907'),
      favourite: { id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] },
    }
    const { storage } = renderWithFavourites(<BoardScreen chrome={chrome} view={viewOf({})} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Plainpalais' }) }))
      await vi.runOnlyPendingTimersAsync()
    })

    expect(storage.read().favourites).toEqual([
      favouriteOf({ id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] }),
    ])
  })

  it('keeps the focus in the header after an unmark on the board of a stop gone from the list, on its name (review F, I2)', async () => {
    const gone = viewOf({ screenState: BoardScreenState.StopNotFound, board: undefined })
    const chrome = stopChrome('Genève, Bel-Air', 'ch:1:sloid:7')
    renderWithFavourites(
      <BoardScreen chrome={chrome} view={gone} />,
      memoryClientStorage({
        ...defaultClientStore(),
        favourites: [{ ...favouriteOf(chrome.favourite), removedFromStopList: true }],
      }),
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Bel-Air' }) }))
      await vi.runOnlyPendingTimersAsync()
    })

    expect(screen.queryByRole('button', { name: t('favourites.toggle', { stop: 'Bel-Air' }) })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Bel-Air' }))
  })

  it.each([
    [StartScreenWay.Back, [t('start.title')], 'home-lead'],
    [StartScreenWay.OwnControl, [t('board.back'), t('start.title')], 'back-button'],
    [StartScreenWay.None, [t('board.back')], 'back-button'],
  ])('maps the start way %s to its controls (StartScreenWay, research R12)', (startWay, names, leadClass) => {
    renderWithFavourites(<BoardScreen chrome={{ ...stopChrome(), startWay }} view={viewOf({})} />)
    const ways = within(header())
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
      .filter((name) => name === t('start.title') || name === t('board.back'))

    expect(ways).toEqual(names)
    expect(header().firstElementChild?.classList.contains(leadClass)).toBe(true)
  })

  it('offers the control on the board of a stop gone from the list only to unmark a favourite (research R11)', () => {
    const gone = viewOf({ screenState: BoardScreenState.StopNotFound, board: undefined })
    const chrome = stopChrome('Genève, Bel-Air', 'ch:1:sloid:7')
    renderWithFavourites(<BoardScreen chrome={chrome} view={gone} />)

    expect(screen.queryByRole('button', { name: t('favourites.toggle', { stop: 'Bel-Air' }) })).toBeNull()
    cleanup()

    const favourite = { ...favouriteOf(chrome.favourite), removedFromStopList: true }
    renderWithFavourites(
      <BoardScreen chrome={chrome} view={gone} />,
      memoryClientStorage({ ...defaultClientStore(), favourites: [favourite] }),
    )

    expect(
      screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Bel-Air' }) }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('puts its own search on the title line, which opens a search that comes back to it (decision 37)', () => {
    const chrome = stopChrome()
    renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)
    const search = within(header()).getByRole('button', { name: searchName })

    expect(search.matches(focusMarkSelector(FocusMark.StopSearch))).toBe(true)
    expect([...header().querySelectorAll('button')].at(-2)).toBe(search)
    expect(header().lastElementChild).toBe(within(header()).getByRole('button', { name: t('menu.open') }))

    fireEvent.click(search)

    expect(chrome.onSearch).toHaveBeenCalledExactlyOnceWith({ kind: ReturnTargetKind.StopSearch })
  })
})
