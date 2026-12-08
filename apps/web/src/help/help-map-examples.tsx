import {
  BoardScreenState,
  type KnownTransportMode,
  lineDeparturesOf,
  Reach,
  type SavedPlace,
  TransportMode,
} from '@nearby-departures/core'
import { stopDisplayName } from '../board/stop-name.ts'
import { PlaceRow } from '../favourites/favourite-rows.tsx'
import { t } from '../i18n/t.ts'
import { LineRows } from '../line/line-rows.tsx'
import { LineHeader } from '../line/line-screen.tsx'
import { rootEmPixels } from '../map/map-room.ts'
import { type MapMarker, MapMarkerKind, squarePixelsOf } from '../map/marker-kinds.ts'
import { MarkerShape } from '../map/marker-shapes.tsx'
import { PlaceBand } from '../place/place-header.tsx'
import { HelpSample } from './help-chapters.ts'
import { ExampleList, HelpExample } from './help-example-frame.tsx'
import {
  helpSampleNow,
  nothing,
  sampleBelAirBoard,
  sampleBelAirStop,
  sampleNearbyBoard,
  sampleWayOut,
} from './help-example-data.ts'
import { helpSampleName } from './help-sample-texts.ts'
import { type HelpText, helpText, HelpTextView } from './help-text.tsx'

const [sampleLeading] = sampleWayOut?.nextDepartures ?? []

export const sampleLineDepartures =
  sampleWayOut === undefined
    ? undefined
    : lineDeparturesOf(sampleBelAirBoard, sampleWayOut.pairs, [sampleBelAirStop.id], helpSampleNow, Reach.FromRider)

export function LineScreenExample() {
  return (
    <HelpExample sample={HelpSample.LineScreen}>
      {sampleWayOut === undefined || sampleLeading === undefined || sampleLineDepartures === undefined ? null : (
        <>
          <LineHeader
            title={sampleLeading.destination}
            identity={sampleWayOut}
            state={BoardScreenState.Live}
            board={sampleNearbyBoard}
            boardNow={helpSampleNow}
            onBack={nothing}
            onRefresh={nothing}
          />
          <LineRows
            departures={sampleLineDepartures.departures}
            stops={sampleBelAirBoard.stops}
            titleDestinationId={sampleLeading.destinationId}
            now={helpSampleNow}
            showsDistances
          />
        </>
      )}
    </HelpExample>
  )
}

const samplePoint = { latitude: sampleBelAirStop.latitude, longitude: sampleBelAirStop.longitude }
const sampleHeadingDegrees = 40
const sampleAccuracyEms = 1.4

function stopIcon(kind: MapMarkerKind.Stop | MapMarkerKind.StackedStop, mode: KnownTransportMode): MapMarker {
  return { kind, stopId: sampleBelAirStop.id, mode, point: samplePoint, onBoard: true }
}

interface LegendSample {
  caption: HelpText
  marker: (emPixels: number) => MapMarker
  accuracyEms?: number
}

export const legendSamples: readonly LegendSample[] = [
  {
    caption: helpText('help.sample.legend.platform'),
    marker: (emPixels) => ({
      kind: MapMarkerKind.Platform,
      stopId: sampleBelAirStop.id,
      designation: 'A',
      point: samplePoint,
      offset: { x: 0, y: 0 },
      widthPixels: squarePixelsOf(emPixels),
      onBoard: true,
    }),
  },
  { caption: helpText('help.sample.legend.stop'), marker: () => stopIcon(MapMarkerKind.Stop, TransportMode.Bus) },
  {
    caption: helpText('help.sample.legend.stacked'),
    marker: () => stopIcon(MapMarkerKind.StackedStop, TransportMode.Tram),
  },
  { caption: helpText('help.sample.legend.rider'), marker: () => ({ kind: MapMarkerKind.Rider, point: samplePoint }) },
  {
    caption: helpText('help.sample.legend.heading'),
    marker: () => ({ kind: MapMarkerKind.Rider, point: samplePoint, heading: sampleHeadingDegrees }),
  },
  {
    caption: helpText('help.sample.legend.accuracy'),
    marker: () => ({ kind: MapMarkerKind.Rider, point: samplePoint }),
    accuracyEms: sampleAccuracyEms,
  },
  { caption: helpText('help.sample.legend.place'), marker: () => ({ kind: MapMarkerKind.Place, point: samplePoint }) },
  {
    caption: helpText('help.sample.legend.candidate'),
    marker: () => ({ kind: MapMarkerKind.Candidate, point: samplePoint }),
  },
]

export function MapLegend() {
  const emPixels = rootEmPixels()

  return (
    <ExampleList name={helpSampleName(HelpSample.MapLegend)}>
      {legendSamples.map(({ caption, marker, accuracyEms }) => (
        <li key={caption.key} className="help-sample">
          <span className="visually-hidden">{t('help.example.item')}</span>
          <span className="help-sample-marker" aria-hidden="true">
            <MarkerShape
              marker={marker(emPixels)}
              accuracyPixels={accuracyEms === undefined ? undefined : accuracyEms * emPixels}
            />
          </span>
          <span className="help-sample-caption">
            <HelpTextView text={caption} />
          </span>
        </li>
      ))}
    </ExampleList>
  )
}

const samplePlaceName = t('place.defaultName', { stop: stopDisplayName(sampleBelAirStop.name) })

export function PlaceBandExample() {
  return (
    <HelpExample sample={HelpSample.PlaceBand}>
      <PlaceBand name={samplePlaceName} onBackToPosition={nothing} onSave={nothing} />
    </HelpExample>
  )
}

export const sampleSavedPlace: SavedPlace = {
  id: '6f1d2c3b-4a59-4e68-9f7a-8b9c0d1e2f30',
  name: t('help.sample.place.home'),
  defaultName: samplePlaceName,
  ...samplePoint,
}

const notRenaming = { open: false, onOpen: nothing, onSubmit: nothing, onCancel: nothing }

export function PlaceEntryExample() {
  return (
    <HelpExample sample={HelpSample.PlaceEntry}>
      <ul className="favourites-list">
        <PlaceRow
          saved={sampleSavedPlace}
          renaming={notRenaming}
          index={0}
          count={1}
          editing
          onOpen={nothing}
          onMove={nothing}
          onRemove={nothing}
        />
      </ul>
    </HelpExample>
  )
}
