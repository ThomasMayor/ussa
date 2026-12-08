import { type Departure, type HiddenLine, Reach, TransportMode, type WayOut } from '@nearby-departures/core'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reducedMotionQuery } from '../../src/board/motion.ts'
import { WayOutRow } from '../../src/board/way-out-row.tsx'
import { t } from '../../src/i18n/t.ts'
import { wayOutIdentity } from '../support/way-outs.ts'

const now = Date.parse('2026-11-19T07:31:56+01:00')
const minute = 60_000
const rowWidth = 400
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'

function departure(minutes: number, stopId = belAir): Departure {
  const at = new Date(now + minutes * minute).toISOString()

  return {
    destinationId: 'test:Bernex-Vailly',
    stopId,
    lineId: 'ojp:91014:D',
    directionId: 'R',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'Bernex-Vailly',
    timetabledAt: at,
    estimatedAt: at,
    cancelled: false,
    extraTrip: false,
    tripId: `trip-${String(minutes)}`,
    situationIds: [],
  }
}

const wayOut: WayOut = {
  ...wayOutIdentity('ojp:91014:D|R', belAir, TransportMode.Tram, '14'),
  lineIds: ['ojp:91014:D', 'ojp:91014:E'],
  nextDepartures: [departure(3), departure(8)],
  otherStops: [{ stopId: cornavin, nextDepartures: [departure(6, cornavin)] }],
}

const tram14: HiddenLine = { lineIds: ['ojp:91014:D', 'ojp:91014:E'], lineCode: '14', mode: TransportMode.Tram }

interface Rendered {
  onHideLine: ReturnType<typeof vi.fn<(line: HiddenLine) => Promise<boolean>>>
  onToggleOtherStops: ReturnType<typeof vi.fn<() => void>>
  rerender: (key: string) => void
}

function rowItem(key: string, swipes: boolean, rendered: Omit<Rendered, 'rerender'>) {
  return (
    <ul>
      <WayOutRow
        reach={Reach.FromRider}
        key={key}
        wayOut={wayOut}
        stops={
          new Map([
            [belAir, { name: 'Genève, Bel-Air', walkingDistanceMeters: 20 }],
            [cornavin, { name: 'Genève, gare Cornavin', walkingDistanceMeters: 370 }],
          ])
        }
        now={now}
        expanded={false}
        onToggleOtherStops={rendered.onToggleOtherStops}
        onHideLine={swipes ? rendered.onHideLine : undefined}
      />
    </ul>
  )
}

function renderRow(swipes = true): Rendered {
  const handlers = {
    onHideLine: vi.fn<(line: HiddenLine) => Promise<boolean>>(() => Promise.resolve(true)),
    onToggleOtherStops: vi.fn<() => void>(),
  }
  const { rerender } = render(rowItem('first', swipes, handlers))

  return {
    ...handlers,
    rerender: (key) => {
      rerender(rowItem(key, swipes, handlers))
    },
  }
}

function item(): HTMLElement {
  return screen.getByRole('listitem')
}

function row(): HTMLElement {
  const found = item().querySelector<HTMLElement>('.way-out-row')
  if (found === null) {
    throw new Error('No row')
  }

  return found
}

function pointer(type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number, y = 300): void {
  fireEvent[type](item(), { clientX: x, clientY: y, pointerId: 1, isPrimary: true })
}

function drag(fromX: number, toX: number, toY = 300): void {
  pointer('pointerDown', fromX)
  pointer('pointerMove', fromX + Math.sign(toX - fromX) * 12, toY === 300 ? 300 : 300 + Math.sign(toY - 300) * 12)
  pointer('pointerMove', toX, toY)
}

function otherStopsToggle(): HTMLElement {
  const found = item().querySelector<HTMLElement>('button.other-stops-toggle')
  if (found === null) {
    throw new Error('No « +n » toggle')
  }

  return found
}

function underlayText(): string | undefined {
  return item().querySelector('.swipe-underlay')?.textContent ?? undefined
}

function reduceMotion(reduced: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: reduced && query === reducedMotionQuery, media: query }),
  })
}

let animate: ReturnType<typeof vi.fn>

beforeEach(() => {
  reduceMotion(false)
  animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: () => undefined }))
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: rowWidth, height: 70 }),
  )
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(rowWidth)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  reduceMotion(false)
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: () => undefined })
})

describe('WayOutRow swipe to hide a line (T097, FR-022, AS-6.1, AS-6.2)', () => {
  it('follows the finger, with the eye-off layer under the row, and asks to drag on before the point', () => {
    renderRow()
    drag(300, 420)

    expect(row().style.transform).toBe('translateX(120px)')
    expect(underlayText()).toBe(t('board.swipe.drag'))
  })

  it('says the line will be hidden once past half the row width, and hides it on release, after the slide-out', async () => {
    const { onHideLine } = renderRow()
    drag(100, 300)

    expect(underlayText()).toBe(t('board.swipe.release', { line: '14' }))

    pointer('pointerUp', 300)
    await act(async () => {
      await Promise.resolve()
    })

    expect(animate).toHaveBeenCalledWith(
      [{ transform: 'translateX(200px)' }, { transform: `translateX(${String(rowWidth)}px)` }],
      expect.objectContaining({ id: 'slide-out', duration: 170 }),
    )
    expect(onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
  })

  it('hides it the same way to the left', async () => {
    const { onHideLine } = renderRow()
    drag(300, 90)
    pointer('pointerUp', 90)
    await act(async () => {
      await Promise.resolve()
    })

    expect(animate).toHaveBeenCalledWith(
      [{ transform: 'translateX(-210px)' }, { transform: `translateX(-${String(rowWidth)}px)` }],
      expect.objectContaining({ id: 'slide-out' }),
    )
    expect(onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
  })

  it('puts the row back in place when the phone refuses the hiding (FR-007)', async () => {
    const { onHideLine } = renderRow()
    onHideLine.mockResolvedValue(false)
    drag(100, 300)
    pointer('pointerUp', 300)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
    expect(animate).toHaveBeenLastCalledWith(
      [{ transform: `translateX(${String(rowWidth)}px)` }, { transform: 'translateX(0px)' }],
      expect.objectContaining({ id: 'swipe-back' }),
    )
  })

  it('snaps back and hides nothing on a short swipe', () => {
    const { onHideLine } = renderRow()
    drag(300, 450)
    pointer('pointerUp', 450)

    expect(onHideLine).not.toHaveBeenCalled()
    expect(row().style.transform).toBe('')
    expect(animate).toHaveBeenCalledWith(
      [{ transform: 'translateX(150px)' }, { transform: 'translateX(0px)' }],
      expect.objectContaining({ id: 'swipe-back' }),
    )
  })

  it('leaves a vertical or a mostly vertical gesture to the scroll', () => {
    const { onHideLine } = renderRow()
    drag(300, 330, 520)

    expect(row().style.transform).toBe('')
    expect(underlayText()).toBeUndefined()

    pointer('pointerUp', 330, 520)

    expect(row().style.transform).toBe('')
    expect(onHideLine).not.toHaveBeenCalled()
  })

  it('never starts from a band of 48 px at either screen edge, left to the system back gesture', () => {
    const { onHideLine } = renderRow()
    drag(20, 400)
    pointer('pointerUp', 400)
    drag(window.innerWidth - 20, window.innerWidth - 400)
    pointer('pointerUp', window.innerWidth - 400)

    expect(underlayText()).toBeUndefined()
    expect(onHideLine).not.toHaveBeenCalled()
  })

  it('swallows the click that ends a drag, so « +n » does not open', () => {
    const { onToggleOtherStops } = renderRow()
    const toggle = otherStopsToggle()
    drag(300, 420)
    pointer('pointerUp', 420)
    fireEvent.click(toggle)

    expect(onToggleOtherStops).not.toHaveBeenCalled()

    fireEvent.click(toggle)

    expect(onToggleOtherStops).toHaveBeenCalledOnce()
  })

  it('cancels a drag when the row is remounted, and hides nothing', () => {
    const { onHideLine, rerender } = renderRow()
    drag(100, 320)
    rerender('second')
    pointer('pointerUp', 320)

    expect(onHideLine).not.toHaveBeenCalled()
    expect(row().style.transform).toBe('')
  })

  it('cancels a drag the system takes over (pointercancel), and hides nothing', async () => {
    const { onHideLine } = renderRow()
    drag(100, 320)
    fireEvent.pointerCancel(item(), { pointerId: 1, isPrimary: true })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(onHideLine).not.toHaveBeenCalled()
    expect(row().style.transform).toBe('')
  })

  it('does nothing on a stop board, where the badge stays a plain badge', () => {
    const { onHideLine } = renderRow(false)
    drag(100, 320)

    expect(row().style.transform).toBe('')
    expect(underlayText()).toBeUndefined()

    pointer('pointerUp', 320)

    expect(row().style.transform).toBe('')
    expect(onHideLine).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) })).toBeNull()
  })
})

describe('WayOutRow swipe edge cases (Review G M1–M4)', () => {
  function heldAnimation() {
    const cancel = vi.fn<() => void>()
    animate.mockReturnValue({ finished: new Promise(() => undefined), cancel })
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      configurable: true,
      value: () => [{ cancel }],
    })

    return cancel
  }

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  })

  it('keeps following the first finger when a second finger touches the row', async () => {
    const { onHideLine } = renderRow()
    drag(100, 220)
    fireEvent.pointerDown(item(), { clientX: 500, clientY: 300, pointerId: 2, isPrimary: false })
    pointer('pointerMove', 320)

    expect(row().style.transform).toBe('translateX(220px)')

    pointer('pointerUp', 320)
    await act(async () => {
      await Promise.resolve()
    })

    expect(onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
  })

  it('keeps the sand layer and its label under the row while it slides out', () => {
    heldAnimation()
    renderRow()
    drag(100, 300)
    pointer('pointerUp', 300)

    expect(underlayText()).toBe(t('board.swipe.release', { line: '14' }))
    expect(item().querySelector('.swipe-underlay-past')).not.toBeNull()
  })

  it('keeps the layer under the row while it snaps back', () => {
    heldAnimation()
    renderRow()
    drag(300, 420)
    pointer('pointerUp', 420)

    expect(underlayText()).toBe(t('board.swipe.drag'))
  })

  it('stops a snap-back as soon as a new drag locks, so the row follows the finger', () => {
    const cancel = heldAnimation()
    renderRow()
    drag(300, 420)
    pointer('pointerUp', 420)

    const cancelledBefore = cancel.mock.calls.length
    drag(300, 400)

    expect(cancel.mock.calls.length).toBeGreaterThan(cancelledBefore)
    expect(row().style.transform).toBe('translateX(100px)')
  })

  it('lets a click without a pointer (keyboard, switch access) through after a drag the system cancelled', () => {
    const { onToggleOtherStops } = renderRow()
    drag(300, 420)
    fireEvent.pointerCancel(item(), { pointerId: 1, isPrimary: true })
    fireEvent.click(otherStopsToggle())

    expect(onToggleOtherStops).toHaveBeenCalledOnce()
  })

  it('lets a later click without a pointer through after a drag ended by lifting the finger', async () => {
    const { onToggleOtherStops } = renderRow()
    drag(300, 420)
    pointer('pointerUp', 420)
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
    })
    fireEvent.click(otherStopsToggle())

    expect(onToggleOtherStops).toHaveBeenCalledOnce()
  })
})

describe('WayOutRow hiding without a swipe (T097, AS-6.3, design evaluation rule 6)', () => {
  it('unfolds « Masquer la ligne 14 » from the badge, and hides the line from it', () => {
    const { onHideLine } = renderRow()
    const badge = screen.getByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) })

    expect(badge.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(badge)

    expect(badge.getAttribute('aria-expanded')).toBe('true')
    expect(item().querySelector('.line-actions-hint')?.textContent).toBe(t('board.line.hideHint'))

    fireEvent.click(screen.getByRole('button', { name: t('board.line.hide', { line: '14' }) }))

    expect(onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
  })

  it('folds the strip again from the badge', () => {
    renderRow()
    const badge = screen.getByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) })
    fireEvent.click(badge)
    fireEvent.click(badge)

    expect(badge.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: t('board.line.hide', { line: '14' }) })).toBeNull()
  })
})

describe('WayOutRow swipe under reduced motion (T097, AS-6.6)', () => {
  it('moves nothing, shows the release chip above the row past the point, and hides at once on release', () => {
    reduceMotion(true)
    const { onHideLine } = renderRow()
    drag(100, 200)

    expect(item().querySelector('.swipe-chip')).toBeNull()

    pointer('pointerMove', 320)

    expect(row().style.transform).toBe('')
    expect(underlayText()).toBeUndefined()
    expect(item().querySelector('.swipe-chip')?.textContent).toBe(t('board.swipe.release', { line: '14' }))

    pointer('pointerUp', 320)

    expect(animate).not.toHaveBeenCalled()
    expect(onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
  })
})
