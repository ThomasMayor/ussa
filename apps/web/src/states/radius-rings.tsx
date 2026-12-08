import { never, SearchRadius } from '@nearby-departures/core'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'

export enum RingsPlace {
  InCard = 'InCard',
  AfterActions = 'AfterActions',
}

const ringRadii: readonly SearchRadius[] = [SearchRadius.Nearby, SearchRadius.Wider, SearchRadius.Widest]

function ringsClass(place: RingsPlace): string {
  switch (place) {
    case RingsPlace.InCard:
      return 'radius-rings radius-rings-in-card'
    case RingsPlace.AfterActions:
      return 'radius-rings radius-rings-after-actions'
    default:
      return never(place)
  }
}

function shareOf(radius: SearchRadius): string {
  return String(radius / SearchRadius.Widest)
}

function ringClass(radius: SearchRadius, searched: SearchRadius): string {
  if (radius > searched) {
    return 'radius-ring radius-ring-beyond'
  }

  return radius === searched ? 'radius-ring radius-ring-current' : 'radius-ring'
}

export function RadiusRings({ searched, place }: { searched: SearchRadius; place: RingsPlace }) {
  return (
    <div className={ringsClass(place)} aria-hidden="true">
      {ringRadii.map((radius, index) => (
        <span
          key={radius}
          className={ringClass(radius, searched)}
          style={{ '--ring-share': shareOf(radius), zIndex: ringRadii.length - index }}
        />
      ))}
      {ringRadii.map((radius) => (
        <span key={radius} className="radius-ring-label" style={{ '--ring-share': shareOf(radius) }}>
          {t('state.noStopNearby.ring', { radius: numberText(radius) })}
        </span>
      ))}
      <span className="radius-rings-centre" />
    </div>
  )
}
