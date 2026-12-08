import { never, staleAfterMilliseconds, type WayOutStop } from '@nearby-departures/core'
import { ageText, DataAgeFace, dataAgeClassOf, DataAgeKind, type DataAgeReading } from '../board/data-age.tsx'
import { notesReferenceOf } from '../board/departure-time.tsx'
import { DepartureTimes } from '../board/departure-times.tsx'
import { WithoutFineClock } from '../board/fine-clock.tsx'
import { type FavouriteStore, FavouritesProvider } from '../favourites/favourite-toggle.tsx'
import { t } from '../i18n/t.ts'
import { WithoutAppMenu } from '../menu/app-menu.tsx'
import {
  LineActionsExample,
  NearbyHeaderExample,
  RowExample,
  SearchResultExample,
  StopGroupExample,
  StopHeaderExample,
} from './help-board-examples.tsx'
import { HelpSample } from './help-chapters.ts'
import { ExampleList } from './help-example-frame.tsx'
import {
  helpSampleNow,
  sampleDeparture,
  sampleFavourites,
  sampleInstant,
  sampleMinute,
  sampleStopId,
  sampleTime,
} from './help-example-data.ts'
import { LineScreenExample, MapLegend, PlaceBandExample, PlaceEntryExample } from './help-map-examples.tsx'
import { helpSampleName } from './help-sample-texts.ts'
import {
  BannerExample,
  FavouritesEditingExample,
  MenuExample,
  SettingsExample,
  StartExample,
  StatesExample,
  UpdateMessageExample,
} from './help-screen-examples.tsx'
import { figure, type HelpText, helpText, HelpTextView, label } from './help-text.tsx'

interface TimesSample {
  caption: HelpText
  stop: WayOutStop
  walkingDistanceMeters: number
}

const nextEarly = sampleDeparture('next', 6, { estimatedAt: sampleTime(4) })
const tooLate = sampleDeparture('late', 1, { estimatedAt: sampleTime(1) })
const afterWalk = sampleDeparture('after', 9, { estimatedAt: sampleTime(9) })

export const timesSamples: readonly TimesSample[] = [
  {
    caption: helpText('help.sample.times.next'),
    stop: { stopId: sampleStopId, nextDepartures: [nextEarly], nextCountingAt: sampleInstant(4) },
    walkingDistanceMeters: 40,
  },
  {
    caption: helpText('help.sample.times.now', { now: label('time.nowShort') }),
    stop: { stopId: sampleStopId, nextDepartures: [sampleDeparture('now', 0.5, { estimatedAt: sampleTime(0.5) })] },
    walkingDistanceMeters: 10,
  },
  {
    caption: helpText('help.sample.times.delayed'),
    stop: { stopId: sampleStopId, nextDepartures: [sampleDeparture('delayed', 8, { estimatedAt: sampleTime(11) })] },
    walkingDistanceMeters: 40,
  },
  {
    caption: helpText('help.sample.times.timetabled'),
    stop: { stopId: sampleStopId, nextDepartures: [sampleDeparture('timetabled', 19)] },
    walkingDistanceMeters: 40,
  },
  {
    caption: helpText('help.sample.times.tooLate'),
    stop: {
      stopId: sampleStopId,
      nextDepartures: [tooLate, afterWalk],
      nextCountingAt: sampleInstant(9),
    },
    walkingDistanceMeters: 340,
  },
  {
    caption: helpText('help.sample.times.cancelled'),
    stop: { stopId: sampleStopId, nextDepartures: [sampleDeparture('cancelled', 9, { cancelled: true })] },
    walkingDistanceMeters: 40,
  },
  {
    caption: helpText('help.sample.times.departed'),
    stop: {
      stopId: sampleStopId,
      nextDepartures: [],
      lastDeparted: sampleDeparture('departed', -2, { estimatedAt: sampleTime(-2) }),
    },
    walkingDistanceMeters: 40,
  },
]

interface AgesSample {
  caption: HelpText
  reading: DataAgeReading
}

const staleMinutes = staleAfterMilliseconds / sampleMinute

export const agesSamples: readonly AgesSample[] = [
  {
    caption: helpText('help.sample.ages.live', { minutes: figure(staleMinutes) }),
    reading: { kind: DataAgeKind.Live },
  },
  {
    caption: helpText('help.sample.ages.upToDate', { minutes: figure(staleMinutes) }),
    reading: { kind: DataAgeKind.UpToDate },
  },
  {
    caption: helpText('help.sample.ages.stale', { minutes: figure(staleMinutes) }),
    reading: { kind: DataAgeKind.Old, age: ageText(3 * sampleMinute) },
  },
]

function TimesSamples() {
  return (
    <ExampleList name={helpSampleName(HelpSample.Times)}>
      {timesSamples.map(({ caption, stop, walkingDistanceMeters }) => {
        const [first] = stop.nextDepartures
        const shown = first ?? stop.lastDeparted
        const reference = notesReferenceOf(shown, shown)

        return (
          <li key={caption.key} className="help-sample">
            <span className="visually-hidden">{t('help.example.item')}</span>
            <span className="help-sample-times">
              <DepartureTimes
                stop={stop}
                reference={reference}
                walkingDistanceMeters={walkingDistanceMeters}
                now={helpSampleNow}
              />
            </span>
            <span className="help-sample-caption">
              <HelpTextView text={caption} />
            </span>
          </li>
        )
      })}
    </ExampleList>
  )
}

function AgesSamples() {
  return (
    <ExampleList name={helpSampleName(HelpSample.Ages)}>
      {agesSamples.map(({ caption, reading }) => (
        <li key={caption.key} className="help-sample">
          <span className="visually-hidden">{t('help.example.item')}</span>
          <span className="help-sample-age">
            <span className={dataAgeClassOf(reading)}>
              <DataAgeFace reading={reading} />
            </span>
          </span>
          <span className="help-sample-caption">
            <HelpTextView text={caption} />
          </span>
        </li>
      ))}
    </ExampleList>
  )
}

function SampleOf({ sample }: { sample: HelpSample }) {
  switch (sample) {
    case HelpSample.Times:
      return <TimesSamples />
    case HelpSample.Ages:
      return <AgesSamples />
    case HelpSample.Row:
      return <RowExample />
    case HelpSample.LineActions:
      return <LineActionsExample />
    case HelpSample.LineScreen:
      return <LineScreenExample />
    case HelpSample.StopGroup:
      return <StopGroupExample />
    case HelpSample.MapLegend:
      return <MapLegend />
    case HelpSample.PlaceBand:
      return <PlaceBandExample />
    case HelpSample.PlaceEntry:
      return <PlaceEntryExample />
    case HelpSample.NearbyHeader:
      return <NearbyHeaderExample />
    case HelpSample.StopHeader:
      return <StopHeaderExample />
    case HelpSample.SearchResult:
      return <SearchResultExample />
    case HelpSample.Start:
      return <StartExample />
    case HelpSample.FavouritesEditing:
      return <FavouritesEditingExample />
    case HelpSample.Menu:
      return <MenuExample />
    case HelpSample.Settings:
      return <SettingsExample />
    case HelpSample.Banner:
      return <BannerExample />
    case HelpSample.States:
      return <StatesExample />
    case HelpSample.UpdateMessage:
      return <UpdateMessageExample />
    default:
      return never(sample)
  }
}

const sampleFavouriteStore: FavouriteStore = { favourites: sampleFavourites, update: () => Promise.resolve(false) }

export function HelpSampleView({ sample }: { sample: HelpSample }) {
  return (
    <WithoutFineClock>
      <WithoutAppMenu>
        <FavouritesProvider value={sampleFavouriteStore}>
          <SampleOf sample={sample} />
        </FavouritesProvider>
      </WithoutAppMenu>
    </WithoutFineClock>
  )
}
