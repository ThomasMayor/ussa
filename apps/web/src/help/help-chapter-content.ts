import {
  boardRefreshIntervalMilliseconds,
  clockThresholdMinutes,
  departedWindowMilliseconds,
  minimumSearchQueryLength,
  never,
  nextDeparturesPerWayOut,
  SearchRadius,
  staleAfterMilliseconds,
  walkingSpeedMetersPerHour,
} from '@nearby-departures/core'
import { poorAccuracyMeters } from '../position/position-source.ts'
import { helpCards, helpCardTerm, helpCardText } from './help-cards.ts'
import { HelpChapter, type HelpChapterContent, HelpSample, item, sample } from './help-chapters.ts'
import { lineScreen, map, places } from './help-map-chapters.ts'
import { figure, helpText, label } from './help-text.tsx'

const refreshSeconds = boardRefreshIntervalMilliseconds / 1000
const staleMinutes = staleAfterMilliseconds / 60_000
const departedMinutes = departedWindowMilliseconds / 60_000
const walkingKilometresPerHour = walkingSpeedMetersPerHour / 1000

function essentials(): HelpChapterContent {
  return {
    title: helpText('help.essentials.title'),
    lead: helpText('help.essentials.lead', { app: label('app.name') }),
    items: [
      item(helpText('help.essentials.opening.term'), helpText('help.essentials.opening.text')),
      item(
        helpText('help.essentials.radius.term'),
        helpText('help.essentials.radius.text', {
          nearby: figure(SearchRadius.Nearby),
          wider: figure(SearchRadius.Wider),
          widest: figure(SearchRadius.Widest),
        }),
      ),
      item(
        helpText('help.essentials.refresh.term'),
        helpText('help.essentials.refresh.text', {
          seconds: figure(refreshSeconds),
          minutes: figure(staleMinutes),
          stale: label('board.staleShort'),
        }),
      ),
      item(
        helpText('help.essentials.walking.term'),
        helpText('help.essentials.walking.text', { speed: figure(walkingKilometresPerHour) }),
      ),
    ],
  }
}

function start(): HelpChapterContent {
  return {
    title: helpText('help.start.title'),
    lead: helpText('help.start.lead'),
    items: [
      sample(HelpSample.Start),
      item(helpText('help.start.nearby.term', { nearby: label('start.nearby') }), helpText('help.start.nearby.text')),
      item(
        helpText('help.start.favourites.term'),
        helpText('help.start.favourites.text', { favourites: label('favourites.title') }),
      ),
      item(
        helpText('help.start.search.term'),
        helpText('help.start.search.text', { search: label('search.placeholder'), nearby: label('start.nearby') }),
      ),
      item(helpText('help.start.house.term'), helpText('help.start.house.text', { start: label('start.title') })),
    ],
  }
}

function nearbyBoard(): HelpChapterContent {
  const views = { byLine: label('board.view.byLine'), byStop: label('board.view.byStop') }
  const header = {
    ...views,
    start: label('start.title'),
    search: label('search.placeholder'),
    menu: label('menu.open'),
  }

  return {
    title: helpText('help.nearby.title'),
    lead: helpText('help.nearby.lead'),
    items: [
      sample(HelpSample.NearbyHeader),
      item(helpText('help.nearby.header.term'), helpText('help.nearby.header.text', header)),
      item(helpText('help.nearby.view.term', views), helpText('help.nearby.view.text', views)),
      item(
        helpText('help.nearby.notice.term'),
        helpText('help.nearby.notice.text', { accuracy: figure(poorAccuracyMeters) }),
      ),
      item(helpText('help.nearby.hide.term'), helpText('help.nearby.hide.text', { drag: label('board.swipe.drag') })),
      item(
        helpText('help.nearby.hideWithoutSwipe.term'),
        helpText('help.nearby.hideWithoutSwipe.text', { actions: label('board.line.actions.label') }),
      ),
      sample(HelpSample.LineActions),
      item(
        helpText('help.nearby.showAgain.term'),
        helpText('help.nearby.showAgain.text', {
          settings: label('settings.title'),
          lines: label('settings.lines.title'),
        }),
      ),
      item(helpText('help.nearby.source.term'), helpText('help.nearby.source.text')),
    ],
  }
}

function readingRow(): HelpChapterContent {
  return {
    title: helpText('help.row.title'),
    lead: helpText('help.row.lead', { count: figure(nextDeparturesPerWayOut) }),
    items: [
      sample(HelpSample.Row),
      item(helpText('help.row.badge.term'), helpText('help.row.badge.text')),
      sample(HelpSample.Times),
      item(helpText('help.row.next.term'), helpText('help.row.next.text')),
      item(helpText('help.row.realTime.term'), helpText('help.row.realTime.text')),
      item(
        helpText('help.row.now.term', { now: label('time.nowShort') }),
        helpText('help.row.now.text', { clock: figure(clockThresholdMinutes) }),
      ),
      item(helpText('help.row.delay.term'), helpText('help.row.delay.text')),
      item(
        helpText('help.row.cancelled.term', { cancelled: label('departure.cancelledShort') }),
        helpText('help.row.cancelled.text'),
      ),
      item(
        helpText('help.row.departed.term', { departed: label('departure.departed') }),
        helpText('help.row.departed.text', { minutes: figure(departedMinutes) }),
      ),
      item(helpText('help.row.tooLate.term'), helpText('help.row.tooLate.text')),
      item(helpText('help.row.notes.term'), helpText('help.row.notes.text')),
      item(helpText('help.row.otherStops.term'), helpText('help.row.otherStops.text', { also: label('row.also') })),
      item(helpText('help.row.open.term'), helpText('help.row.open.text')),
    ],
  }
}

function freshness(): HelpChapterContent {
  const minutes = { minutes: figure(staleMinutes) }

  return {
    title: helpText('help.freshness.title'),
    lead: helpText('help.freshness.lead', { seconds: figure(refreshSeconds) }),
    items: [
      sample(HelpSample.Ages),
      item(
        helpText('help.freshness.live.term', { live: label('board.live') }),
        helpText('help.freshness.live.text', minutes),
      ),
      item(
        helpText('help.freshness.upToDate.term', { upToDate: label('board.upToDate') }),
        helpText('help.freshness.upToDate.text', minutes),
      ),
      item(
        helpText('help.freshness.stale.term', { stale: label('board.staleShort') }),
        helpText('help.freshness.stale.text', { ...minutes, stale: label('board.staleShort') }),
      ),
      item(
        helpText('help.freshness.banner.term'),
        helpText('help.freshness.banner.text', {
          offline: label('board.banner.offlineRecent'),
          serverUnreachable: label('board.banner.serverUnreachableRecent'),
          providerDown: label('board.banner.providerDownRecent'),
          serverError: label('board.banner.serverErrorRecent'),
          stopIndexLoading: label('board.banner.stopIndexLoadingRecent'),
        }),
      ),
      sample(HelpSample.Banner),
      item(helpText('help.freshness.offline.term'), helpText('help.freshness.offline.text')),
    ],
  }
}

function byStop(): HelpChapterContent {
  return {
    title: helpText('help.byStop.title'),
    lead: helpText('help.byStop.lead'),
    items: [
      sample(HelpSample.StopGroup),
      item(
        helpText('help.byStop.header.term'),
        helpText('help.byStop.header.text', { favourite: label('favourites.toggle.label') }),
      ),
      item(helpText('help.byStop.empty.term', { empty: label('board.stopEmpty') }), helpText('help.byStop.empty.text')),
      item(
        helpText('help.byStop.onlyHidden.term', { onlyHidden: label('board.stopOnlyHiddenLines') }),
        helpText('help.byStop.onlyHidden.text'),
      ),
    ],
  }
}

function stopBoard(): HelpChapterContent {
  return {
    title: helpText('help.stop.title'),
    lead: helpText('help.stop.lead'),
    items: [
      sample(HelpSample.StopHeader),
      item(
        helpText('help.stop.leading.term'),
        helpText('help.stop.leading.text', {
          favourites: label('favourites.title'),
          back: label('board.back'),
          start: label('start.title'),
        }),
      ),
      item(helpText('help.stop.name.term'), helpText('help.stop.name.text')),
      item(
        helpText('help.stop.star.term', { favourite: label('favourites.toggle.label') }),
        helpText('help.stop.star.text'),
      ),
      item(
        helpText('help.stop.removed.term', { removed: label('board.stopNotFoundShort') }),
        helpText('help.stop.removed.text'),
      ),
    ],
  }
}

function search(): HelpChapterContent {
  return {
    title: helpText('help.search.title'),
    lead: helpText('help.search.lead'),
    items: [
      item(
        helpText('help.search.field.term'),
        helpText('help.search.field.text', { letters: figure(minimumSearchQueryLength) }),
      ),
      item(helpText('help.search.order.term'), helpText('help.search.order.text')),
      sample(HelpSample.SearchResult),
      item(
        helpText('help.search.result.term'),
        helpText('help.search.result.text', { favourite: label('favourites.toggle.label') }),
      ),
    ],
  }
}

function favourites(): HelpChapterContent {
  return {
    title: helpText('help.favourites.title'),
    lead: helpText('help.favourites.lead', { favourites: label('favourites.title') }),
    items: [
      item(
        helpText('help.favourites.add.term'),
        helpText('help.favourites.add.text', { favourite: label('favourites.toggle.label') }),
      ),
      item(
        helpText('help.favourites.edit.term', { edit: label('favourites.edit') }),
        helpText('help.favourites.edit.text'),
      ),
      sample(HelpSample.FavouritesEditing),
      item(
        helpText('help.favourites.undo.term', { undo: label('favourites.undo.action') }),
        helpText('help.favourites.undo.text'),
      ),
      item(
        helpText('help.favourites.removed.term', { removed: label('board.stopNotFoundShort') }),
        helpText('help.favourites.removed.text'),
      ),
      item(helpText('help.favourites.reopen.term'), helpText('help.favourites.reopen.text')),
    ],
  }
}

function menu(): HelpChapterContent {
  const entries = { help: label('help.title'), about: label('about.title') }

  return {
    title: helpText('help.menu.title'),
    lead: helpText('help.menu.lead', {
      menu: label('menu.open'),
      start: label('start.title'),
      favourites: label('favourites.title'),
      settings: label('settings.title'),
      ...entries,
    }),
    items: [
      sample(HelpSample.Menu),
      item(
        helpText('help.menu.savePosition.term', { savePosition: label('menu.savePosition') }),
        helpText('help.menu.savePosition.text', { favourites: label('favourites.title') }),
      ),
      item(helpText('help.menu.close.term'), helpText('help.menu.close.text', { menu: label('menu.open') })),
      item(helpText('help.menu.activation.term'), helpText('help.menu.activation.text', entries)),
    ],
  }
}

function settings(): HelpChapterContent {
  return {
    title: helpText('help.settings.title'),
    lead: helpText('help.settings.lead'),
    items: [
      sample(HelpSample.Settings),
      item(
        helpText('help.settings.modes.term', { modes: label('modes.filter') }),
        helpText('help.settings.modes.text', { showAllModes: label('state.action.showAllModes') }),
      ),
      item(
        helpText('help.settings.lines.term', { lines: label('settings.lines.title') }),
        helpText('help.settings.lines.text', { show: label('settings.lines.show') }),
      ),
      item(helpText('help.settings.notKept.term'), helpText('help.settings.notKept.text')),
    ],
  }
}

function stateCards(): HelpChapterContent {
  return {
    title: helpText('help.states.title'),
    lead: helpText('help.states.lead', { showAllModes: label('state.action.showAllModes') }),
    items: [sample(HelpSample.States), ...helpCards.map((card) => item(helpCardTerm(card), helpCardText(card)))],
  }
}

function phoneAids(): HelpChapterContent {
  return {
    title: helpText('help.phone.title'),
    lead: helpText('help.phone.lead'),
    items: [
      item(helpText('help.phone.screenReader.term'), helpText('help.phone.screenReader.text')),
      item(helpText('help.phone.largeText.term'), helpText('help.phone.largeText.text')),
      item(helpText('help.phone.theme.term'), helpText('help.phone.theme.text')),
      item(
        helpText('help.phone.motion.term'),
        helpText('help.phone.motion.text', { departed: label('departure.departed') }),
      ),
      item(helpText('help.phone.privacy.term'), helpText('help.phone.privacy.text')),
      item(helpText('help.phone.offline.term'), helpText('help.phone.offline.text', { help: label('help.title') })),
    ],
  }
}

function homeScreen(): HelpChapterContent {
  return {
    title: helpText('help.homeScreen.title'),
    lead: helpText('help.homeScreen.lead'),
    items: [
      item(helpText('help.homeScreen.firefox.term'), helpText('help.homeScreen.firefox.text')),
      item(helpText('help.homeScreen.chrome.term'), helpText('help.homeScreen.chrome.text')),
      item(helpText('help.homeScreen.safari.term'), helpText('help.homeScreen.safari.text')),
      item(helpText('help.homeScreen.same.term'), helpText('help.homeScreen.same.text')),
      item(helpText('help.homeScreen.apart.term'), helpText('help.homeScreen.apart.text')),
      item(
        helpText('help.homeScreen.link.term'),
        helpText('help.homeScreen.link.text', { scan: label('activation.scan') }),
      ),
      item(helpText('help.homeScreen.erased.term'), helpText('help.homeScreen.erased.text')),
      item(helpText('help.homeScreen.back.term'), helpText('help.homeScreen.back.text')),
      item(helpText('help.homeScreen.askedAgain.term'), helpText('help.homeScreen.askedAgain.text')),
      item(helpText('help.homeScreen.private.term'), helpText('help.homeScreen.private.text')),
      item(helpText('help.homeScreen.offline.term'), helpText('help.homeScreen.offline.text')),
      item(helpText('help.homeScreen.keepData.term'), helpText('help.homeScreen.keepData.text')),
      item(helpText('help.homeScreen.updates.term'), helpText('help.homeScreen.updates.text')),
      sample(HelpSample.UpdateMessage),
    ],
  }
}

function about(): HelpChapterContent {
  return { title: helpText('help.about.title'), lead: helpText('help.about.lead'), items: [] }
}

export function helpChapterContent(chapter: HelpChapter): HelpChapterContent {
  switch (chapter) {
    case HelpChapter.Essentials:
      return essentials()
    case HelpChapter.Start:
      return start()
    case HelpChapter.NearbyBoard:
      return nearbyBoard()
    case HelpChapter.ReadingRow:
      return readingRow()
    case HelpChapter.Line:
      return lineScreen()
    case HelpChapter.Freshness:
      return freshness()
    case HelpChapter.ByStop:
      return byStop()
    case HelpChapter.Map:
      return map()
    case HelpChapter.Places:
      return places()
    case HelpChapter.StopBoard:
      return stopBoard()
    case HelpChapter.Search:
      return search()
    case HelpChapter.Favourites:
      return favourites()
    case HelpChapter.Menu:
      return menu()
    case HelpChapter.Settings:
      return settings()
    case HelpChapter.StateCards:
      return stateCards()
    case HelpChapter.HomeScreen:
      return homeScreen()
    case HelpChapter.PhoneAids:
      return phoneAids()
    case HelpChapter.About:
      return about()
    default:
      return never(chapter)
  }
}
