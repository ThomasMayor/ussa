import { never } from '@nearby-departures/core'
import { ModeIcon } from '../ui/icons.tsx'
import {
  type MapMarker,
  mapMarkerAttribute,
  MapMarkerKind,
  mapMarkerNameOf,
  mapStopAttribute,
  type StopIconMarker,
} from './marker-kinds.ts'

function StopIcon({ marker, className }: { marker: StopIconMarker; className: string }) {
  return (
    <span
      className={className}
      {...{ [mapMarkerAttribute]: mapMarkerNameOf(marker.kind), [mapStopAttribute]: marker.stopId }}
    >
      {marker.mode === undefined ? (
        <span className="map-stop-plain" />
      ) : (
        <ModeIcon mode={marker.mode} size={15} className="map-stop-icon" />
      )}
    </span>
  )
}

export function LastKnownRing({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="-12 -12 24 24" aria-hidden="true">
      <circle className="map-last-known-ring" r={10.25} />
    </svg>
  )
}

export interface MarkerShapeProps {
  marker: MapMarker
  accuracyPixels?: number | undefined
  accuracyWide?: boolean
  pressed?: boolean
}

export function MarkerShape({ marker, accuracyPixels, accuracyWide = false, pressed = false }: MarkerShapeProps) {
  const pressedClass = pressed ? ' map-marker-pressed' : ''

  switch (marker.kind) {
    case MapMarkerKind.Platform:
      return (
        <span
          className={`map-marker map-square${pressedClass}`}
          style={{ width: `${String(marker.widthPixels)}px` }}
          {...{ [mapMarkerAttribute]: mapMarkerNameOf(marker.kind), [mapStopAttribute]: marker.stopId }}
        >
          <span className="map-square-letter">{marker.designation}</span>
        </span>
      )
    case MapMarkerKind.Stop:
      return <StopIcon marker={marker} className={`map-marker map-square${pressedClass}`} />
    case MapMarkerKind.StackedStop:
      return <StopIcon marker={marker} className={`map-marker map-square map-square-stacked${pressedClass}`} />
    case MapMarkerKind.Rider:
      return (
        <span className="map-rider" {...{ [mapMarkerAttribute]: mapMarkerNameOf(marker.kind) }}>
          {accuracyPixels === undefined ? null : (
            <span
              className={accuracyWide ? 'map-rider-accuracy map-rider-accuracy-wide' : 'map-rider-accuracy'}
              style={{ width: `${String(2 * accuracyPixels)}px`, height: `${String(2 * accuracyPixels)}px` }}
            />
          )}
          {marker.heading === undefined ? null : (
            <svg
              className="map-rider-heading"
              viewBox="-24 -24 48 48"
              style={{ transform: `rotate(${String(marker.heading)}deg)` }}
            >
              <path d="M0 -23.2L9.2 -12.4H-9.2z" />
            </svg>
          )}
          {marker.lastKnown === true ? (
            <LastKnownRing className="map-rider-dot" />
          ) : (
            <svg className="map-rider-dot" viewBox="-12 -12 24 24">
              <circle className="map-rider-disc" r={10.5} />
              <circle className="map-rider-centre" r={3} />
            </svg>
          )}
        </span>
      )
    case MapMarkerKind.Place:
      return (
        <svg className="map-place" viewBox="0 0 24 24" {...{ [mapMarkerAttribute]: mapMarkerNameOf(marker.kind) }}>
          <path className="map-place-body" d="M12 22.5s7.5-6.4 7.5-12.5a7.5 7.5 0 1 0-15 0c0 6.1 7.5 12.5 7.5 12.5z" />
          <circle className="map-place-hole" cx={12} cy={10} r={2.8} />
        </svg>
      )
    case MapMarkerKind.Candidate:
      return (
        <svg
          className="map-candidate"
          viewBox="-12 -12 24 24"
          {...{ [mapMarkerAttribute]: mapMarkerNameOf(marker.kind) }}
        >
          <circle className="map-candidate-halo" r={7} />
          <circle className="map-candidate-ring" r={7} />
          <path className="map-candidate-halo" d="M0 -11v4M0 7v4M-11 0h4M7 0h4" />
          <path className="map-candidate-ring" d="M0 -11v4M0 7v4M-11 0h4M7 0h4" />
        </svg>
      )
    default:
      return never(marker)
  }
}
