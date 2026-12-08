import {
  defaultPlaceNameRadiusMeters,
  maximumPlaceNameLength,
  unsavedPlaceBackgroundLimitMilliseconds,
} from '@nearby-departures/core'
import { poorAccuracyMeters } from '../position/position-source.ts'
import { type HelpChapterContent, HelpSample, item, sample } from './help-chapters.ts'
import { figure, helpText, label } from './help-text.tsx'

const unsavedPlaceMinutes = unsavedPlaceBackgroundLimitMilliseconds / 60_000

export function lineScreen(): HelpChapterContent {
  const views = { byLine: label('board.view.byLine'), byStop: label('board.view.byStop') }

  return {
    title: helpText('help.line.title'),
    lead: helpText('help.line.lead'),
    items: [
      sample(HelpSample.LineScreen),
      item(helpText('help.line.row.term'), helpText('help.line.row.text')),
      item(helpText('help.line.stops.term'), helpText('help.line.stops.text', views)),
      item(helpText('help.line.fresh.term'), helpText('help.line.fresh.text')),
      item(helpText('help.line.end.term', { end: label('line.end') }), helpText('help.line.end.text')),
      item(helpText('help.line.back.term'), helpText('help.line.back.text', { back: label('board.back') })),
    ],
  }
}

export function map(): HelpChapterContent {
  return {
    title: helpText('help.map.title'),
    lead: helpText('help.map.lead'),
    items: [
      item(helpText('help.map.show.term'), helpText('help.map.show.text')),
      sample(HelpSample.MapLegend),
      item(helpText('help.map.move.term'), helpText('help.map.move.text', { zoomHint: label('map.zoomHint') })),
      item(helpText('help.map.follow.term'), helpText('help.map.follow.text')),
      item(helpText('help.map.heading.term'), helpText('help.map.heading.text')),
      item(helpText('help.map.stops.term'), helpText('help.map.stops.text', { settings: label('settings.title') })),
      item(
        helpText('help.map.failures.term'),
        helpText('help.map.failures.text', { incomplete: label('map.incomplete') }),
      ),
      item(helpText('help.map.reader.term'), helpText('help.map.reader.text')),
      item(
        helpText('help.map.credit.term', { attribution: label('map.attribution') }),
        helpText('help.map.credit.text'),
      ),
    ],
  }
}

export function places(): HelpChapterContent {
  const edit = { edit: label('favourites.edit') }

  return {
    title: helpText('help.places.title'),
    lead: helpText('help.places.lead'),
    items: [
      item(
        helpText('help.places.choose.term'),
        helpText('help.places.choose.text', {
          here: label('map.here'),
          chooseOnMap: label('state.action.chooseOnMap'),
        }),
      ),
      sample(HelpSample.PlaceBand),
      item(
        helpText('help.places.board.term'),
        helpText('help.places.board.text', { tooLate: label('departure.tooLate') }),
      ),
      item(
        helpText('help.places.unsaved.term'),
        helpText('help.places.unsaved.text', { minutes: figure(unsavedPlaceMinutes) }),
      ),
      item(
        helpText('help.places.save.term'),
        helpText('help.places.save.text', {
          save: label('place.save'),
          generic: label('place.genericName'),
          radius: figure(defaultPlaceNameRadiusMeters),
        }),
      ),
      sample(HelpSample.PlaceEntry),
      item(
        helpText('help.places.rename.term', { rename: label('favourites.rename.label') }),
        helpText('help.places.rename.text', { ...edit, max: figure(maximumPlaceNameLength) }),
      ),
      item(
        helpText('help.places.position.term', { savePosition: label('position.save') }),
        helpText('help.places.position.text', {
          menuEntry: label('menu.savePosition'),
          accuracy: figure(poorAccuracyMeters),
        }),
      ),
      item(helpText('help.places.area.term'), helpText('help.places.area.text')),
    ],
  }
}
