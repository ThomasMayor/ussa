import { never } from '@nearby-departures/core'

export enum InternalFailure {
  Screen = 'Screen',
  App = 'App',
  Start = 'Start',
}

export enum WayForward {
  TryAgain = 'TryAgain',
  HomePage = 'HomePage',
  Reload = 'Reload',
}

export interface FailedDrawing {
  failure: InternalFailure
  triedAgain: boolean
  offersHomePage: boolean
}

const fewestWaysOfAScreen = 2

export function waysForwardOf({ failure, triedAgain, offersHomePage }: FailedDrawing): readonly WayForward[] {
  switch (failure) {
    case InternalFailure.App:
    case InternalFailure.Start:
      return [WayForward.Reload]
    case InternalFailure.Screen: {
      const ways = [...(triedAgain ? [] : [WayForward.TryAgain]), ...(offersHomePage ? [WayForward.HomePage] : [])]

      return ways.length < fewestWaysOfAScreen ? [...ways, WayForward.Reload] : ways
    }
    default:
      return never(failure)
  }
}
