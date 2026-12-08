import { BoardScreenState, type GeoPoint } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlaceChrome } from '../../src/board/board-chrome.ts'
import { t } from '../../src/i18n/t.ts'
import { mapQuietAfterPillMilliseconds, pillQuietMilliseconds } from '../../src/map/choose-point.ts'
import { MapLoadEvent } from '../../src/map/map-load-state.ts'
import { MapOriginKind } from '../../src/map/map-origin.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { now } from '../support/board-screen-fixtures.ts'
import { boardWith, canvas, type FakeMap, fakeMap, panel, pass, told } from '../support/map-panel.tsx'

const candidate: GeoPoint = { latitude: 46.2061, longitude: 6.1442 }
const place: PlaceChrome = {
  key: 'plainpalais',
  point: { latitude: 46.19812, longitude: 6.14098 },
  name: "Près de l'arrêt Plainpalais",
  onBackToPosition: vi.fn(),
}

const pill = () => panel()?.querySelector<HTMLButtonElement>('.map-pill') ?? null
const reticle = () =>
  panel()?.querySelector('.map-aim-mark:not(.map-aim-mark-away) [data-map-marker="candidate"]') ?? null
const leavingReticle = () => panel()?.querySelector('.map-aim-mark-away [data-map-marker="candidate"]') ?? null
const offers = () => pill() !== null && !(pill()?.classList.contains('map-pill-away') ?? true)

async function drawnMap(map: FakeMap, onOpenLine = vi.fn()) {
  const rendered = renderAnnounced(boardWith(map.chrome, {}, onOpenLine))
  await pass(0)
  await told(map, MapLoadEvent.Drawn)

  return rendered
}

function endTheAnimationOf(mark: Element | null) {
  return act(() => {
    mark?.dispatchEvent(new Event('animationend', { bubbles: true }))
  })
}

function tellTheCandidate(map: FakeMap, point: GeoPoint | undefined) {
  return act(() => {
    map.opened[0]?.onCandidate(point)
  })
}

function thePhoneAsksForLessMotion(asked: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: asked, media: query }))
}

beforeEach(() => {
  vi.useFakeTimers({ now })
  thePhoneAsksForLessMotion(false)
})

afterEach(() => {
  cleanup()
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('choosing a point on the map (T066, FR-010, AS-2.1, design evaluation rules 15, 16 and 43)', () => {
  it("offers nothing until the map tells a candidate point, then the reticle and « Départs autour d'ici »", async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)
    expect(offers()).toBe(false)
    expect(reticle()).toBeNull()

    await tellTheCandidate(map, candidate)
    expect(offers()).toBe(true)
    expect(pill()?.textContent).toBe(t('map.here'))
    expect(reticle()).not.toBeNull()

    await tellTheCandidate(map, undefined)
    expect(offers()).toBe(false)
    expect(reticle()).toBeNull()
  })

  it('lets the reticle and the pill leave with the reverse of their arrival, then clears them (owner, 2026-12-02)', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)

    expect(leavingReticle()).toBeNull()
    expect(pill()?.className).toBe('map-pill map-pill-away')

    await tellTheCandidate(map, candidate)
    expect(pill()?.className).toBe('map-pill')
    expect(leavingReticle()).toBeNull()

    await tellTheCandidate(map, undefined)
    expect(leavingReticle()).not.toBeNull()
    expect(pill()?.className).toBe('map-pill map-pill-away map-pill-left')

    await endTheAnimationOf(leavingReticle())
    expect(leavingReticle()).toBeNull()
    expect(pill()?.className).toBe('map-pill map-pill-away')
  })

  it('keeps the reticle when its arrival ends, and brings it back at once if a point is offered while it leaves', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)
    await tellTheCandidate(map, candidate)

    await endTheAnimationOf(reticle())
    expect(reticle()).not.toBeNull()

    await tellTheCandidate(map, undefined)
    await tellTheCandidate(map, candidate)
    expect(reticle()).not.toBeNull()
    expect(leavingReticle()).toBeNull()
    expect(pill()?.className).toBe('map-pill')
  })

  it('forgets the reticle and the pill at once when the phone asks for less motion, where no animation ends', async () => {
    thePhoneAsksForLessMotion(true)
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)
    await tellTheCandidate(map, candidate)
    expect(reticle()).not.toBeNull()

    await tellTheCandidate(map, undefined)
    expect(reticle()).toBeNull()
    expect(leavingReticle()).toBeNull()
    expect(pill()?.className).toBe('map-pill map-pill-away')

    const another: GeoPoint = { latitude: 46.2071, longitude: 6.1452 }
    await tellTheCandidate(map, another)
    expect(reticle()).not.toBeNull()
    expect(pill()?.className).toBe('map-pill')
  })

  it('lets a reticle that left come back, then leave again, for another point', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)
    await tellTheCandidate(map, candidate)
    await tellTheCandidate(map, undefined)
    await endTheAnimationOf(leavingReticle())

    await tellTheCandidate(map, { latitude: 46.2071, longitude: 6.1452 })
    expect(reticle()).not.toBeNull()

    await tellTheCandidate(map, undefined)
    expect(leavingReticle()).not.toBeNull()
    expect(pill()?.className).toBe('map-pill map-pill-away map-pill-left')
  })

  it('keeps the room of the pill while it is away, so the aim does not move when it comes', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)

    expect(pill()).not.toBeNull()
    expect(panel()?.querySelector('.map-aim-mark')).not.toBeNull()
  })

  it('offers no point on a map that cannot give one to anything', async () => {
    const map = fakeMap()
    await drawnMap(map)
    await tellTheCandidate(map, candidate)

    expect(pill()).toBeNull()
    expect(reticle()).toBeNull()
  })

  it('offers no point while the map shows its loading look', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    renderAnnounced(boardWith(map.chrome))
    await pass(0)
    await tellTheCandidate(map, candidate)

    expect(offers()).toBe(false)
  })

  it('ignores a tap for 300 ms after the pill appeared, then takes the point', async () => {
    const onChoosePoint = vi.fn()
    const map = fakeMap({ onChoosePoint })
    await drawnMap(map)
    await tellTheCandidate(map, candidate)

    await pass(pillQuietMilliseconds - 1)
    fireEvent.click(pill() ?? document.body)
    expect(onChoosePoint).not.toHaveBeenCalled()

    await pass(1)
    fireEvent.click(pill() ?? document.body)
    expect(onChoosePoint).toHaveBeenCalledExactlyOnceWith(candidate)
  })

  it('takes no point from a tap on the pill while it is away', async () => {
    const onChoosePoint = vi.fn()
    const map = fakeMap({ onChoosePoint })
    await drawnMap(map)
    await pass(1000)

    fireEvent.click(pill() ?? document.body)

    expect(onChoosePoint).not.toHaveBeenCalled()
  })

  it('keeps the taps away from the map for 400 ms after the pill was tapped, so a second tap opens no stop', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)
    await tellTheCandidate(map, candidate)
    await pass(pillQuietMilliseconds)
    const onTheMap = vi.fn()
    canvas()?.addEventListener('click', onTheMap)

    fireEvent.click(pill() ?? document.body)
    await pass(mapQuietAfterPillMilliseconds - 1)
    fireEvent.click(canvas() ?? document.body)
    expect(onTheMap).not.toHaveBeenCalled()

    await pass(1)
    fireEvent.click(canvas() ?? document.body)
    expect(onTheMap).toHaveBeenCalledTimes(1)
  })

  it('holds no tap outside the map after the pill was tapped: the board answers at once', async () => {
    const onOpenLine = vi.fn()
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map, onOpenLine)
    await tellTheCandidate(map, candidate)
    await pass(pillQuietMilliseconds)

    fireEvent.click(pill() ?? document.body)
    fireEvent.click(screen.getAllByRole('button', { name: /tous les départs/ })[0] ?? document.body)

    expect(onOpenLine).toHaveBeenCalledTimes(1)
  })

  it('keeps the pill and the reticle from screen readers and from the keyboard', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    await drawnMap(map)
    await tellTheCandidate(map, candidate)

    expect(panel()?.getAttribute('aria-hidden')).toBe('true')
    expect(pill()?.tabIndex).toBe(-1)
    expect(fireEvent.mouseDown(pill() ?? document.body)).toBe(false)
  })
})

describe('the map around a place (T067, AS-2.1, design evaluation rule 17)', () => {
  it('gives the view the place as its origin, and no rider', async () => {
    const map = fakeMap({ onChoosePoint: vi.fn() })
    renderAnnounced(boardWith(map.chrome, { fix: undefined }, vi.fn(), { place }))
    await pass(0)

    expect(map.opened[0]?.inputs.origin).toEqual({ kind: MapOriginKind.Place, point: place.point })
  })

  it('returns to the pin with a pin on the control, and to the rider with the "around me" mark', async () => {
    const around = fakeMap()
    const first = renderAnnounced(boardWith(around.chrome, { fix: undefined }, vi.fn(), { place }))
    await pass(0)
    await told(around, MapLoadEvent.Drawn)
    const control = () => panel()?.querySelector<HTMLButtonElement>('.map-return') ?? null

    expect(control()?.classList.contains('map-return-place')).toBe(true)
    fireEvent.click(control() ?? document.body)
    expect(around.views[0]?.backToStart).toHaveBeenCalledTimes(1)
    first.unmount()

    const rider = fakeMap()
    await drawnMap(rider)
    expect(control()?.classList.contains('map-return-place')).toBe(false)
  })

  it('has nothing to return to when no position can be had', async () => {
    const map = fakeMap()
    renderAnnounced(boardWith(map.chrome, { fix: undefined, screenState: BoardScreenState.LocationDenied }))
    await pass(0)
    await told(map, MapLoadEvent.Drawn)

    expect(panel()?.querySelector('.map-return')).toBeNull()
  })
})
