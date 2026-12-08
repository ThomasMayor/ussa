import { never } from '@nearby-departures/core'
import { ScreenKind } from '../app/use-screen-history.ts'
import type { HelpText } from './help-text.tsx'

export enum HelpChapter {
  Essentials = 'Essentials',
  Start = 'Start',
  NearbyBoard = 'NearbyBoard',
  ReadingRow = 'ReadingRow',
  Line = 'Line',
  Freshness = 'Freshness',
  ByStop = 'ByStop',
  Map = 'Map',
  Places = 'Places',
  StopBoard = 'StopBoard',
  Search = 'Search',
  Favourites = 'Favourites',
  Menu = 'Menu',
  Settings = 'Settings',
  StateCards = 'StateCards',
  HomeScreen = 'HomeScreen',
  PhoneAids = 'PhoneAids',
  About = 'About',
}

export const helpChapters: readonly HelpChapter[] = [
  HelpChapter.Essentials,
  HelpChapter.Start,
  HelpChapter.NearbyBoard,
  HelpChapter.ReadingRow,
  HelpChapter.Line,
  HelpChapter.Freshness,
  HelpChapter.ByStop,
  HelpChapter.Map,
  HelpChapter.Places,
  HelpChapter.StopBoard,
  HelpChapter.Search,
  HelpChapter.Favourites,
  HelpChapter.Menu,
  HelpChapter.Settings,
  HelpChapter.StateCards,
  HelpChapter.HomeScreen,
  HelpChapter.PhoneAids,
  HelpChapter.About,
]

export enum HelpSample {
  Times = 'Times',
  Ages = 'Ages',
  Row = 'Row',
  LineActions = 'LineActions',
  LineScreen = 'LineScreen',
  StopGroup = 'StopGroup',
  MapLegend = 'MapLegend',
  PlaceBand = 'PlaceBand',
  PlaceEntry = 'PlaceEntry',
  NearbyHeader = 'NearbyHeader',
  StopHeader = 'StopHeader',
  SearchResult = 'SearchResult',
  Start = 'Start',
  FavouritesEditing = 'FavouritesEditing',
  Menu = 'Menu',
  Settings = 'Settings',
  Banner = 'Banner',
  States = 'States',
  UpdateMessage = 'UpdateMessage',
}

export enum HelpItemKind {
  Text = 'Text',
  Sample = 'Sample',
}

export type HelpItem =
  | { kind: HelpItemKind.Text; term: HelpText | undefined; text: HelpText }
  | { kind: HelpItemKind.Sample; sample: HelpSample }

export interface HelpChapterContent {
  title: HelpText
  lead: HelpText
  items: readonly HelpItem[]
}

export function helpChapterOfScreen(kind: ScreenKind): HelpChapter | undefined {
  switch (kind) {
    case ScreenKind.Board:
      return HelpChapter.NearbyBoard
    case ScreenKind.Search:
      return HelpChapter.Search
    case ScreenKind.Stop:
      return HelpChapter.StopBoard
    case ScreenKind.Settings:
    case ScreenKind.ReplaceActivation:
      return HelpChapter.Settings
    case ScreenKind.Start:
      return HelpChapter.Start
    case ScreenKind.Favourites:
      return HelpChapter.Favourites
    case ScreenKind.Help:
      return undefined
    case ScreenKind.About:
      return HelpChapter.About
    case ScreenKind.Line:
      return HelpChapter.Line
    default:
      return never(kind)
  }
}

export function item(term: HelpText | undefined, text: HelpText): HelpItem {
  return { kind: HelpItemKind.Text, term, text }
}

export function sample(shown: HelpSample): HelpItem {
  return { kind: HelpItemKind.Sample, sample: shown }
}
