import { never } from '@nearby-departures/core'
import { HelpSample } from './help-chapters.ts'
import { menuEntries } from '../menu/menu-entry.ts'
import { figure, type HelpText, helpText, label } from './help-text.tsx'

export function helpSampleName(sample: HelpSample): HelpText {
  switch (sample) {
    case HelpSample.Times:
      return helpText('help.sample.times.name')
    case HelpSample.Ages:
      return helpText('help.sample.ages.name')
    case HelpSample.Row:
      return helpText('help.sample.row.name')
    case HelpSample.LineActions:
      return helpText('help.sample.lineActions.name')
    case HelpSample.LineScreen:
      return helpText('help.sample.line.name')
    case HelpSample.StopGroup:
      return helpText('help.sample.stopGroup.name', { byStop: label('board.view.byStop') })
    case HelpSample.MapLegend:
      return helpText('help.sample.legend.name')
    case HelpSample.PlaceBand:
      return helpText('help.sample.band.name')
    case HelpSample.PlaceEntry:
      return helpText('help.sample.place.name', { edit: label('favourites.edit') })
    case HelpSample.NearbyHeader:
      return helpText('help.sample.nearbyHeader.name')
    case HelpSample.StopHeader:
      return helpText('help.sample.stopHeader.name')
    case HelpSample.SearchResult:
      return helpText('help.sample.searchResult.name')
    case HelpSample.Start:
      return helpText('help.sample.start.name')
    case HelpSample.FavouritesEditing:
      return helpText('help.sample.favouritesEditing.name', { edit: label('favourites.edit') })
    case HelpSample.Menu:
      return helpText('help.sample.menu.name', { settings: label('settings.title') })
    case HelpSample.Settings:
      return helpText('help.sample.settings.name', { settings: label('settings.title') })
    case HelpSample.Banner:
      return helpText('help.sample.banner.name')
    case HelpSample.States:
      return helpText('help.sample.states.name')
    case HelpSample.UpdateMessage:
      return helpText('help.sample.update.name')
    default:
      return never(sample)
  }
}

export function helpSampleParts(sample: HelpSample): readonly HelpText[] {
  switch (sample) {
    case HelpSample.Times:
    case HelpSample.Ages:
    case HelpSample.MapLegend:
      return []
    case HelpSample.Row:
      return [
        helpText('help.sample.row.badge'),
        helpText('help.sample.row.direction'),
        helpText('help.sample.row.times'),
      ]
    case HelpSample.LineActions:
      return [
        helpText('help.sample.lineActions.badge', { actions: label('board.line.actions.label') }),
        helpText('help.sample.lineActions.hide', { hide: label('board.line.hide.label') }),
      ]
    case HelpSample.LineScreen:
      return [helpText('help.sample.line.header', { back: label('board.back') }), helpText('help.sample.line.rows')]
    case HelpSample.PlaceBand:
      return [
        helpText('help.sample.band.place'),
        helpText('help.sample.band.save', { save: label('place.save') }),
        helpText('help.sample.band.back', { back: label('place.backToPosition') }),
      ]
    case HelpSample.PlaceEntry:
      return [
        helpText('help.sample.place.open'),
        helpText('help.sample.place.rename', { rename: label('favourites.rename.label') }),
      ]
    case HelpSample.StopGroup:
      return [
        helpText('help.sample.stopGroup.header'),
        helpText('help.sample.stopGroup.star', { favourite: label('favourites.toggle.label') }),
        helpText('help.sample.stopGroup.rows'),
      ]
    case HelpSample.NearbyHeader:
      return [
        helpText('help.sample.nearbyHeader.start', { start: label('start.title') }),
        helpText('help.sample.nearbyHeader.age'),
        helpText('help.sample.nearbyHeader.view', {
          byLine: label('board.view.byLine'),
          byStop: label('board.view.byStop'),
        }),
        helpText('help.sample.nearbyHeader.search', { search: label('search.placeholder') }),
        helpText('help.sample.nearbyHeader.menu', { menu: label('menu.open') }),
      ]
    case HelpSample.StopHeader:
      return [
        helpText('help.sample.stopHeader.lead', { start: label('start.title'), back: label('board.back') }),
        helpText('help.sample.stopHeader.title'),
        helpText('help.sample.stopHeader.star', { favourite: label('favourites.toggle.label') }),
        helpText('help.sample.stopHeader.end', { search: label('search.placeholder'), menu: label('menu.open') }),
      ]
    case HelpSample.SearchResult:
      return [
        helpText('help.sample.searchResult.open'),
        helpText('help.sample.searchResult.star', { favourite: label('favourites.toggle.label') }),
      ]
    case HelpSample.Start:
      return [
        helpText('help.sample.start.nearby', { nearby: label('start.nearby') }),
        helpText('help.sample.start.search', { search: label('search.placeholder') }),
        helpText('help.sample.start.favourite'),
      ]
    case HelpSample.FavouritesEditing:
      return [
        helpText('help.sample.favouritesEditing.move', {
          moveUp: label('favourites.moveUp.label'),
          moveDown: label('favourites.moveDown.label'),
        }),
        helpText('help.sample.favouritesEditing.remove', { remove: label('favourites.remove.label') }),
        helpText('help.sample.favouritesEditing.undo', { undo: label('favourites.undo.action') }),
      ]
    case HelpSample.Menu:
      return [helpText('help.sample.menu.entries', { count: figure(menuEntries.length) })]
    case HelpSample.Settings:
      return [
        helpText('help.sample.settings.modes'),
        helpText('help.sample.settings.lines', { show: label('settings.lines.show') }),
      ]
    case HelpSample.Banner:
      return [helpText('help.sample.banner.text'), helpText('help.sample.banner.retry')]
    case HelpSample.States:
      return [helpText('help.sample.states.cards')]
    case HelpSample.UpdateMessage:
      return [
        helpText('help.sample.update.sign'),
        helpText('help.sample.update.end'),
        helpText('help.sample.update.tap'),
      ]
    default:
      return never(sample)
  }
}
