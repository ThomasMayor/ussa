import { never } from '@nearby-departures/core'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from './use-screen-history.ts'
import { rowOpenerOf } from '../board/row-opener.ts'
import { FocusMark, focusMarkSelector } from '../ui/dom-marks.ts'

function favouriteOpenerOf(container: HTMLElement, entryId: string): HTMLElement | null {
  return (
    [...container.querySelectorAll<HTMLElement>('[data-favourite-id]')].find(
      (favourite) => favourite.dataset.favouriteId === entryId,
    ) ?? null
  )
}

export function returnTargetElement(container: HTMLElement, returnTo: ReturnTarget | undefined): HTMLElement | null {
  switch (returnTo?.kind) {
    case undefined:
      return null
    case ReturnTargetKind.HeaderSearch:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.HeaderSearch))
    case ReturnTargetKind.StateSearch:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.StateSearch))
    case ReturnTargetKind.StopSearch:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.StopSearch))
    case ReturnTargetKind.StartSearch:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.StartSearch))
    case ReturnTargetKind.Menu:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.Menu))
    case ReturnTargetKind.Result:
      return (
        [...container.querySelectorAll<HTMLElement>('[data-stop-id]')].find(
          (result) => result.dataset.stopId === returnTo.stopId,
        ) ?? null
      )
    case ReturnTargetKind.NearbyChoice:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.NearbyChoice))
    case ReturnTargetKind.Favourite:
      return favouriteOpenerOf(container, returnTo.stopId)
    case ReturnTargetKind.Place:
      return favouriteOpenerOf(container, returnTo.placeId)
    case ReturnTargetKind.Row:
      return rowOpenerOf(container, returnTo.pairs, returnTo.stopId)
    case ReturnTargetKind.MapMarker:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.List))
    case ReturnTargetKind.ReplaceActivation:
      return container.querySelector<HTMLElement>(focusMarkSelector(FocusMark.ReplaceActivation))
    default:
      return never(returnTo)
  }
}

const launchedMarks = [FocusMark.Heading, FocusMark.PlaceName, FocusMark.Title, FocusMark.List]

export function launchedElement(container: HTMLElement): HTMLElement | null {
  return launchedMarks.reduce<HTMLElement | null>(
    (found, mark) => found ?? container.querySelector<HTMLElement>(focusMarkSelector(mark)),
    null,
  )
}

export function screenArrivalElement(
  screen: HTMLElement,
  arrival: ArrivalKind,
  returnTo: ReturnTarget | undefined,
): HTMLElement | null {
  const heading = screen.querySelector<HTMLElement>(focusMarkSelector(FocusMark.Heading))

  switch (arrival) {
    case ArrivalKind.Initial:
      return null
    case ArrivalKind.Opened:
      return heading
    case ArrivalKind.Returned:
      return returnTargetElement(screen, returnTo) ?? heading
    default:
      return never(arrival)
  }
}
