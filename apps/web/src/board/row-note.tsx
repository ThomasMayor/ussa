import {
  type Departure,
  departedMarkOf,
  effectiveAtMilliseconds,
  timeDisplayOf,
  type WayOutStop,
} from '@nearby-departures/core'
import { conjunctionText } from '../i18n/list.ts'
import { t } from '../i18n/t.ts'
import {
  departedLabelOf,
  type Differences,
  differencesOf,
  type NotesReference,
  platformLabel,
  timeLabelOf,
  withMinuteSigns,
} from './departure-time.tsx'
import { useFineNow } from './fine-clock.tsx'

interface NoteGroup {
  departure: Departure
  differences: Differences
  labels: string[]
}

function noteKeyOf(departure: Departure, differences: Differences): string {
  return JSON.stringify([
    differences.destination ? departure.destinationId : '',
    differences.platform ? (platformLabel(departure) ?? '') : '',
  ])
}

function noteTextOf({ departure, differences, labels }: NoteGroup): string {
  const times = conjunctionText(labels)
  const platform = platformLabel(departure) ?? ''

  if (differences.destination && differences.platform) {
    return t('departure.destinationPlatformNote', { times, destination: departure.destination, platform })
  }

  return differences.destination
    ? t('departure.destinationNote', { times, destination: departure.destination })
    : t('departure.platformNote', { times, platform })
}

function rowNotesOf(stop: WayOutStop, reference: NotesReference, now: number): string[] {
  const labelled = [
    ...(stop.lastDeparted === undefined
      ? []
      : [
          {
            departure: stop.lastDeparted,
            label: departedLabelOf(
              departedMarkOf(effectiveAtMilliseconds(stop.lastDeparted), stop.lastDeparted.cancelled, now),
            ),
          },
        ]),
    ...stop.nextDepartures.map((departure) => ({
      departure,
      label: timeLabelOf(timeDisplayOf(effectiveAtMilliseconds(departure), now)),
    })),
  ]
  const groups = new Map<string, NoteGroup>()

  for (const { departure, label } of labelled) {
    const differences = differencesOf(departure, reference)
    if (!differences.destination && !differences.platform) {
      continue
    }

    const key = noteKeyOf(departure, differences)
    const group = groups.get(key) ?? { departure, differences, labels: [] }
    group.labels.push(label)
    groups.set(key, group)
  }

  return [...groups.values()].map(noteTextOf)
}

interface RowNoteProps {
  stop: WayOutStop
  reference: NotesReference
  now: number
}

export function RowNote({ stop, reference, now }: RowNoteProps) {
  const notes = rowNotesOf(stop, reference, useFineNow(now))

  if (notes.length === 0) {
    return null
  }

  return (
    <span className="row-note" aria-hidden="true">
      {withMinuteSigns(notes.join(' · '))}
    </span>
  )
}
