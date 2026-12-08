import { never } from '@nearby-departures/core'
import { useRef, useState } from 'preact/hooks'

export const axisLockPixels = 10
export const edgeBandPixels = 48
export const hideFractionOfRow = 0.5

export enum GestureAxis {
  Undecided = 'Undecided',
  Horizontal = 'Horizontal',
  Vertical = 'Vertical',
}

export enum SwipeOutcome {
  Hide = 'Hide',
  Return = 'Return',
}

export function gestureAxisOf(dx: number, dy: number): GestureAxis {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < axisLockPixels) {
    return GestureAxis.Undecided
  }

  return Math.abs(dx) > Math.abs(dy) ? GestureAxis.Horizontal : GestureAxis.Vertical
}

export function swipeOutcomeOf(dx: number, rowWidth: number): SwipeOutcome {
  return rowWidth > 0 && Math.abs(dx) >= rowWidth * hideFractionOfRow ? SwipeOutcome.Hide : SwipeOutcome.Return
}

export function startsInEdgeZone(x: number, viewportWidth: number): boolean {
  return x < edgeBandPixels || x > viewportWidth - edgeBandPixels
}

interface Gesture {
  pointerId: number
  startX: number
  startY: number
  axis: GestureAxis
}

export interface RowSwipe {
  offset: number
  pastPoint: boolean
  dragged: boolean
  onPointerDown: (event: PointerEvent) => void
  onPointerMove: (event: PointerEvent) => void
  onPointerUp: (event: PointerEvent) => void
  onPointerCancel: () => void
  onClickCapture: (event: MouseEvent) => void
}

export interface RowSwipeOptions {
  enabled: boolean
  rowWidth: () => number
  viewportWidth: () => number
  onDragStart: () => void
  onRelease: (outcome: SwipeOutcome, offset: number) => void
}

export function useRowSwipe({ enabled, rowWidth, viewportWidth, onDragStart, onRelease }: RowSwipeOptions): RowSwipe {
  const gestureRef = useRef<Gesture | undefined>(undefined)
  const draggedRef = useRef(false)
  const [offset, setOffset] = useState(0)

  const reset = () => {
    gestureRef.current = undefined
    setOffset(0)
  }

  return {
    offset,
    pastPoint: offset !== 0 && swipeOutcomeOf(offset, rowWidth()) === SwipeOutcome.Hide,
    dragged: offset !== 0,
    onPointerDown: (event) => {
      if (!event.isPrimary) {
        return
      }

      draggedRef.current = false

      if (!enabled || startsInEdgeZone(event.clientX, viewportWidth())) {
        gestureRef.current = undefined
        return
      }

      gestureRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        axis: GestureAxis.Undecided,
      }
    },
    onPointerMove: (event) => {
      const gesture = gestureRef.current
      if (gesture?.pointerId !== event.pointerId) {
        return
      }

      const dx = event.clientX - gesture.startX
      const dy = event.clientY - gesture.startY

      if (gesture.axis === GestureAxis.Undecided) {
        gesture.axis = gestureAxisOf(dx, dy)

        if (gesture.axis === GestureAxis.Horizontal) {
          onDragStart()
        }
      }

      switch (gesture.axis) {
        case GestureAxis.Undecided:
          return
        case GestureAxis.Vertical:
          reset()
          return
        case GestureAxis.Horizontal:
          draggedRef.current = true
          setOffset(dx)
          return
        default:
          return never(gesture.axis)
      }
    },
    onPointerUp: (event) => {
      const gesture = gestureRef.current
      if (gesture?.pointerId !== event.pointerId) {
        return
      }

      const dx = event.clientX - gesture.startX
      gestureRef.current = undefined

      if (gesture.axis !== GestureAxis.Horizontal) {
        setOffset(0)
        return
      }

      onRelease(swipeOutcomeOf(dx, rowWidth()), dx)
      setOffset(0)
      window.setTimeout(() => {
        draggedRef.current = false
      }, 0)
    },
    onPointerCancel: () => {
      const gesture = gestureRef.current
      draggedRef.current = false
      reset()

      if (gesture?.axis === GestureAxis.Horizontal) {
        onRelease(SwipeOutcome.Return, 0)
      }
    },
    onClickCapture: (event) => {
      if (draggedRef.current) {
        event.preventDefault()
        event.stopPropagation()
        draggedRef.current = false
      }
    },
  }
}
