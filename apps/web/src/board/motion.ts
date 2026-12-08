import { never } from '@nearby-departures/core'

export enum MotionKind {
  Leave = 'Leave',
  Arrive = 'Arrive',
  Sweep = 'Sweep',
}

export enum SwipeMotion {
  SwipeBack = 'SwipeBack',
  SlideOut = 'SlideOut',
}

interface Motion {
  id: string
  keyframes: Keyframe[]
  duration: number
  easing: string
}

export const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

function motionOf(kind: MotionKind): Motion {
  switch (kind) {
    case MotionKind.Leave:
      return {
        id: 'leave',
        keyframes: [
          { opacity: 0, transform: 'translateX(1.25em)' },
          { opacity: 1, transform: 'none' },
        ],
        duration: 320,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      }
    case MotionKind.Arrive:
      return {
        id: 'arrive',
        keyframes: [
          { opacity: 0.35, transform: 'scale(0.86)' },
          { opacity: 1, transform: 'none' },
        ],
        duration: 280,
        easing: 'ease-out',
      }
    case MotionKind.Sweep:
      return {
        id: 'sweep',
        keyframes: [
          { transform: 'scaleX(0)', opacity: 1 },
          { transform: 'scaleX(1)', opacity: 1, offset: 0.7 },
          { transform: 'scaleX(1)', opacity: 0 },
        ],
        duration: 800,
        easing: 'ease-out',
      }
    default:
      return never(kind)
  }
}

export function playMotion(element: Element, kind: MotionKind): void {
  if (window.matchMedia(reducedMotionQuery).matches) {
    return
  }

  const { id, keyframes, duration, easing } = motionOf(kind)
  element.animate(keyframes, { id, duration, easing })
}

const swipeBackMilliseconds = 180
const slideOutMilliseconds = 170

function swipeTimingOf(motion: SwipeMotion): { id: string; duration: number; easing: string } {
  switch (motion) {
    case SwipeMotion.SwipeBack:
      return { id: 'swipe-back', duration: swipeBackMilliseconds, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }
    case SwipeMotion.SlideOut:
      return { id: 'slide-out', duration: slideOutMilliseconds, easing: 'ease-in' }
    default:
      return never(motion)
  }
}

export function playSwipe(element: Element, motion: SwipeMotion, fromPixels: number, toPixels: number): Promise<void> {
  if (window.matchMedia(reducedMotionQuery).matches || typeof element.animate !== 'function') {
    return Promise.resolve()
  }

  const { id, duration, easing } = swipeTimingOf(motion)
  const animation = element.animate(
    [{ transform: `translateX(${String(fromPixels)}px)` }, { transform: `translateX(${String(toPixels)}px)` }],
    { id, duration, easing, fill: 'forwards' },
  )

  return animation.finished.then(
    () => {
      if (motion === SwipeMotion.SwipeBack) {
        animation.cancel()
      }
    },
    () => undefined,
  )
}
