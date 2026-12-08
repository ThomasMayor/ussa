import { isKnownTransportMode, never, type TransportMode } from '@nearby-departures/core'
import { conjunctionText } from '../i18n/list.ts'
import { ModeIcon } from '../ui/icons.tsx'
import { modeBadgeClasses } from './line-badge.tsx'
import { modeLabel } from './mode-label.ts'

export enum StopModesPlace {
  SearchResult = 'SearchResult',
  FavouriteRow = 'FavouriteRow',
  StopGroup = 'StopGroup',
}

function listClassOf(place: StopModesPlace): string {
  switch (place) {
    case StopModesPlace.SearchResult:
    case StopModesPlace.FavouriteRow:
      return 'search-result-modes'
    case StopModesPlace.StopGroup:
      return 'stop-group-modes'
    default:
      return never(place)
  }
}

function chipClassOf(place: StopModesPlace): string {
  switch (place) {
    case StopModesPlace.SearchResult:
    case StopModesPlace.FavouriteRow:
      return 'search-result-mode'
    case StopModesPlace.StopGroup:
      return 'stop-group-mode'
    default:
      return never(place)
  }
}

export function StopModes({ modes, place }: { modes: readonly TransportMode[]; place: StopModesPlace }) {
  const known = modes.filter(isKnownTransportMode)

  return (
    <>
      <span className={listClassOf(place)} aria-hidden="true">
        {known.map((mode) => (
          <span key={mode} className={`${chipClassOf(place)} ${modeBadgeClasses(mode)}`}>
            <ModeIcon mode={mode} size={15} />
          </span>
        ))}
      </span>
      {place === StopModesPlace.StopGroup ? null : (
        <span className="visually-hidden">{conjunctionText(known.map(modeLabel))}</span>
      )}
    </>
  )
}
