import type { RefObject } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { GestureAxis, gestureAxisOf } from './row-swipe.ts'

export const pullTriggerPixels = 56
export const pullMaximumPixels = 72
const pullResistance = 0.5

export function pullDistance(startY: number, currentY: number): number {
  return Math.max(0, Math.min(pullMaximumPixels, (currentY - startY) * pullResistance))
}

export function usePullToRefresh(scroller: RefObject<HTMLElement | null>, onRefresh: () => void): number {
  const [pulled, setPulled] = useState(0)
  const refreshRef = useRef(onRefresh)

  useEffect(() => {
    refreshRef.current = onRefresh
  }, [onRefresh])

  useEffect(() => {
    const element = scroller.current
    if (element === null) {
      return
    }

    let startX = 0
    let startY: number | undefined
    let axis = GestureAxis.Undecided
    let distance = 0

    function started(event: TouchEvent): void {
      const touch = event.touches[0]
      startX = touch?.clientX ?? 0
      startY = element !== null && element.scrollTop <= 0 && touch !== undefined ? touch.clientY : undefined
      axis = GestureAxis.Undecided
      distance = 0
    }

    function moved(event: TouchEvent): void {
      const touch = event.touches[0]
      if (startY === undefined || touch === undefined) {
        return
      }

      if (axis === GestureAxis.Undecided) {
        axis = gestureAxisOf(touch.clientX - startX, touch.clientY - startY)
      }

      if (axis === GestureAxis.Horizontal) {
        startY = undefined
        distance = 0
        setPulled(0)
        return
      }

      distance = pullDistance(startY, touch.clientY)
      setPulled(distance)
    }

    function ended(): void {
      if (startY !== undefined && distance >= pullTriggerPixels) {
        refreshRef.current()
      }

      startY = undefined
      distance = 0
      setPulled(0)
    }

    element.addEventListener('touchstart', started, { passive: true })
    element.addEventListener('touchmove', moved, { passive: true })
    element.addEventListener('touchend', ended)
    element.addEventListener('touchcancel', ended)
    return () => {
      element.removeEventListener('touchstart', started)
      element.removeEventListener('touchmove', moved)
      element.removeEventListener('touchend', ended)
      element.removeEventListener('touchcancel', ended)
    }
  }, [scroller])

  return pulled
}
