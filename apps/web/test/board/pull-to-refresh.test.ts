import { act, renderHook } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'
import {
  pullDistance,
  pullMaximumPixels,
  pullTriggerPixels,
  usePullToRefresh,
} from '../../src/board/pull-to-refresh.ts'

describe('pullDistance (FR-021)', () => {
  it('follows the finger at half its distance, without going above the start', () => {
    expect(pullDistance(100, 100)).toBe(0)
    expect(pullDistance(100, 160)).toBe(30)
    expect(pullDistance(100, 40)).toBe(0)
  })

  it('stops at the maximum, beyond the distance that triggers a refresh', () => {
    expect(pullDistance(100, 100 + 2 * pullTriggerPixels)).toBe(pullTriggerPixels)
    expect(pullDistance(100, 900)).toBe(pullMaximumPixels)
    expect(pullMaximumPixels).toBeGreaterThan(pullTriggerPixels)
  })
})

function touchOn(element: HTMLElement, type: string, x: number, y: number): void {
  const event = new Event(type)
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] })
  element.dispatchEvent(event)
}

describe('usePullToRefresh and a sideways gesture (002 research R14: one axis rule)', () => {
  it('gives up the pull once the gesture locks horizontally, and refreshes nothing', async () => {
    const scroller = document.createElement('div')
    document.body.append(scroller)
    const onRefresh = vi.fn<() => void>()
    const { result } = renderHook(() => usePullToRefresh({ current: scroller }, onRefresh))

    await act(() => {
      touchOn(scroller, 'touchstart', 100, 100)
      touchOn(scroller, 'touchmove', 160, 140)
      touchOn(scroller, 'touchmove', 160, 260)
      touchOn(scroller, 'touchend', 160, 260)
    })

    expect(result.current).toBe(0)
    expect(onRefresh).not.toHaveBeenCalled()
    scroller.remove()
  })

  it('still pulls on a vertical gesture', async () => {
    const scroller = document.createElement('div')
    document.body.append(scroller)
    const onRefresh = vi.fn<() => void>()
    renderHook(() => usePullToRefresh({ current: scroller }, onRefresh))

    await act(() => {
      touchOn(scroller, 'touchstart', 100, 100)
      touchOn(scroller, 'touchmove', 104, 260)
      touchOn(scroller, 'touchend', 104, 260)
    })

    expect(onRefresh).toHaveBeenCalledOnce()
    scroller.remove()
  })

  it('keeps pulling once the gesture is locked vertically, even if the finger then drifts sideways', async () => {
    const scroller = document.createElement('div')
    document.body.append(scroller)
    const onRefresh = vi.fn<() => void>()
    renderHook(() => usePullToRefresh({ current: scroller }, onRefresh))

    await act(() => {
      touchOn(scroller, 'touchstart', 100, 100)
      touchOn(scroller, 'touchmove', 102, 130)
      touchOn(scroller, 'touchmove', 260, 240)
      touchOn(scroller, 'touchend', 260, 240)
    })

    expect(onRefresh).toHaveBeenCalledOnce()
    scroller.remove()
  })
})
