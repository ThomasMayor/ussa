import { never } from '@nearby-departures/core'
import drawing from './internal-error.svg?raw'

export enum DrawingPlace {
  InCard = 'InCard',
  AfterActions = 'AfterActions',
}

function drawingClass(place: DrawingPlace): string {
  switch (place) {
    case DrawingPlace.InCard:
      return 'internal-error-drawing internal-error-drawing-in-card'
    case DrawingPlace.AfterActions:
      return 'internal-error-drawing internal-error-drawing-after-actions'
    default:
      return never(place)
  }
}

export function InternalErrorDrawing({ place }: { place: DrawingPlace }) {
  return <div className={drawingClass(place)} aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawing }} />
}
