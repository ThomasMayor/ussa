import { describe, expect, it } from 'vitest'
import { InternalFailure, WayForward, waysForwardOf } from '../../src/errors/internal-failure.ts'

describe('the ways forward after an internal error (006 T086, data-model "Internal error", FR-048)', () => {
  const screen = { failure: InternalFailure.Screen, triedAgain: false, offersHomePage: true }

  it('offers to try again, then the Page d’accueil, when a screen could not be drawn', () => {
    expect(waysForwardOf(screen)).toEqual([WayForward.TryAgain, WayForward.HomePage])
  })

  it('drops « Réessayer » after a try that failed, so that it never loops', () => {
    expect(waysForwardOf({ ...screen, triedAgain: true })).toEqual([WayForward.HomePage, WayForward.Reload])
  })

  it('offers the reload where there is no Page d’accueil to go to', () => {
    expect(waysForwardOf({ ...screen, offersHomePage: false })).toEqual([WayForward.TryAgain, WayForward.Reload])
    expect(waysForwardOf({ ...screen, offersHomePage: false, triedAgain: true })).toEqual([WayForward.Reload])
  })

  it('offers the reload alone when the app could not start, or not draw what holds its screens', () => {
    for (const failure of [InternalFailure.Start, InternalFailure.App]) {
      expect(waysForwardOf({ ...screen, failure })).toEqual([WayForward.Reload])
    }
  })
})
