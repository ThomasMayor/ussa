import { BoardScreenState } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { now } from '../support/board-screen-fixtures.ts'
import { canvas, control, fakeMap, pass, shownBoard } from '../support/map-panel.tsx'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a map that cannot be shown (SC-008, FR-007, rules 6 and 48, edge case "The map cannot load")', () => {
  it('says so in a strip when its code cannot be had, and tries again on « Réessayer »', async () => {
    let fails = true
    const map = fakeMap({ loads: () => (fails ? Promise.reject(new Error('offline')) : Promise.resolve()) })
    await shownBoard(map)

    expect(screen.getByText(t('map.unavailable'))).toBeTruthy()
    expect(canvas()).toBeNull()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)

    fails = false
    fireEvent.click(screen.getByText(t('state.action.retry')))
    await pass(0)

    expect(screen.queryByText(t('map.unavailable'))).toBeNull()
    expect(map.opened).toHaveLength(1)
  })

  it('says that the map is unavailable offline when the board itself is offline', async () => {
    const map = fakeMap({ loads: () => Promise.reject(new Error('offline')) })
    await shownBoard(map, { screenState: BoardScreenState.Offline })

    expect(screen.getByText(t('map.unavailableOffline'))).toBeTruthy()
  })

  it('says that the phone cannot draw the map, with nothing to retry', async () => {
    const map = fakeMap({ draws: false })
    await shownBoard(map)

    expect(screen.getByText(t('map.unsupported'))).toBeTruthy()
    expect(screen.queryByText(t('state.action.retry'))).toBeNull()
    expect(map.loads).not.toHaveBeenCalled()
    expect(map.opened).toHaveLength(0)
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
  })

  it('says so at once, before the board has answered, so the rows do not move a second time (rule 6)', async () => {
    const map = fakeMap({ draws: false })
    await shownBoard(map, { screenState: BoardScreenState.Loading })

    expect(screen.getByText(t('map.unsupported'))).toBeTruthy()
    expect(document.querySelector('.map-loading')).toBeNull()
    expect(map.loads).not.toHaveBeenCalled()
  })

  it('says the same when the map could not be created after all', async () => {
    const map = fakeMap()
    await shownBoard(map)

    await act(() => map.opened[0]?.onCannotDraw())

    expect(screen.getByText(t('map.unsupported'))).toBeTruthy()
    expect(canvas()).toBeNull()
    expect(map.views[0]?.remove).toHaveBeenCalledTimes(1)
  })

  it('hides the strip from screen readers and the keyboard', async () => {
    await shownBoard(fakeMap({ loads: () => Promise.reject(new Error('offline')) }))
    const strip = document.querySelector('.map-strip')

    expect(strip?.getAttribute('aria-hidden')).toBe('true')
    expect(strip?.querySelector('button')?.tabIndex).toBe(-1)
  })

  it('says that the map does not cover a position outside its area, and asks for nothing', async () => {
    const map = fakeMap()
    await shownBoard(map, { fix: { latitude: 52.52, longitude: 13.405, accuracyMeters: 10 } })

    expect(screen.getByText(t('map.outsideArea'))).toBeTruthy()
    expect(map.loads).not.toHaveBeenCalled()
    expect(map.chrome.api.mapStops).not.toHaveBeenCalled()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
  })

  it('leaves the control in place when the map failed, so the rider can hide it', async () => {
    const map = fakeMap({ loads: () => Promise.reject(new Error('offline')) })
    await shownBoard(map)

    fireEvent.click(control() ?? document.body)

    expect(map.chrome.onShownChange).toHaveBeenCalledWith(false)
  })
})
