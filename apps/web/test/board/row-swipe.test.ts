import { describe, expect, it } from 'vitest'
import {
  axisLockPixels,
  edgeBandPixels,
  GestureAxis,
  gestureAxisOf,
  startsInEdgeZone,
  SwipeOutcome,
  swipeOutcomeOf,
} from '../../src/board/row-swipe.ts'

describe('the swipe rules (research R14, design evaluation "Swipe constants")', () => {
  it('keeps the gesture undecided below the axis lock, then locks it to the larger axis', () => {
    expect(axisLockPixels).toBe(10)
    expect(gestureAxisOf(9, 9)).toBe(GestureAxis.Undecided)
    expect(gestureAxisOf(-9, 0)).toBe(GestureAxis.Undecided)
    expect(gestureAxisOf(10, 3)).toBe(GestureAxis.Horizontal)
    expect(gestureAxisOf(-12, 11)).toBe(GestureAxis.Horizontal)
    expect(gestureAxisOf(4, 10)).toBe(GestureAxis.Vertical)
    expect(gestureAxisOf(10, -10)).toBe(GestureAxis.Vertical)
  })

  it('hides at half the row width, in either direction, and returns just below it', () => {
    expect(swipeOutcomeOf(205.9, 412)).toBe(SwipeOutcome.Return)
    expect(swipeOutcomeOf(206, 412)).toBe(SwipeOutcome.Hide)
    expect(swipeOutcomeOf(-206, 412)).toBe(SwipeOutcome.Hide)
    expect(swipeOutcomeOf(-205, 412)).toBe(SwipeOutcome.Return)
    expect(swipeOutcomeOf(300, 0)).toBe(SwipeOutcome.Return)
  })

  it('never starts a swipe within 48 px of either screen edge', () => {
    expect(edgeBandPixels).toBe(48)
    expect(startsInEdgeZone(47, 412)).toBe(true)
    expect(startsInEdgeZone(48, 412)).toBe(false)
    expect(startsInEdgeZone(364, 412)).toBe(false)
    expect(startsInEdgeZone(365, 412)).toBe(true)
  })
})
