import { never } from '@nearby-departures/core'

export enum FocusMark {
  Heading = 'Heading',
  Title = 'Title',
  List = 'List',
  Menu = 'Menu',
  Undo = 'Undo',
  HeaderSearch = 'HeaderSearch',
  StateSearch = 'StateSearch',
  StopSearch = 'StopSearch',
  StartSearch = 'StartSearch',
  NearbyChoice = 'NearbyChoice',
  Row = 'Row',
  PlaceName = 'PlaceName',
  ReplaceActivation = 'ReplaceActivation',
}

export enum ComponentMark {
  Screen = 'Screen',
  ScreenHeader = 'ScreenHeader',
  MenuEntry = 'MenuEntry',
  FreshSweepBar = 'FreshSweepBar',
  DepartedMark = 'DepartedMark',
  WayOutTimes = 'WayOutTimes',
  NextDepartureTime = 'NextDepartureTime',
  BoardBody = 'BoardBody',
  BoardLead = 'BoardLead',
  MapPanel = 'MapPanel',
  MapCanvas = 'MapCanvas',
  MapControl = 'MapControl',
  PlaceBand = 'PlaceBand',
  UpdateMessage = 'UpdateMessage',
}

const focusAttribute = 'data-focus'
const componentAttribute = 'data-component-name'

function focusMarkValue(mark: FocusMark): string {
  switch (mark) {
    case FocusMark.Heading:
      return 'heading'
    case FocusMark.Title:
      return 'title'
    case FocusMark.List:
      return 'list'
    case FocusMark.Menu:
      return 'menu'
    case FocusMark.Undo:
      return 'undo'
    case FocusMark.HeaderSearch:
      return 'header-search'
    case FocusMark.StateSearch:
      return 'state-search'
    case FocusMark.StopSearch:
      return 'stop-search'
    case FocusMark.StartSearch:
      return 'start-search'
    case FocusMark.NearbyChoice:
      return 'nearby-choice'
    case FocusMark.Row:
      return 'row'
    case FocusMark.PlaceName:
      return 'place-name'
    case FocusMark.ReplaceActivation:
      return 'replace-activation'
    default:
      return never(mark)
  }
}

function componentMarkValue(mark: ComponentMark): string {
  switch (mark) {
    case ComponentMark.Screen:
      return 'screen'
    case ComponentMark.ScreenHeader:
      return 'screen-header'
    case ComponentMark.MenuEntry:
      return 'menu-entry'
    case ComponentMark.FreshSweepBar:
      return 'fresh-sweep-bar'
    case ComponentMark.DepartedMark:
      return 'departed-mark'
    case ComponentMark.WayOutTimes:
      return 'way-out-times'
    case ComponentMark.NextDepartureTime:
      return 'next-departure-time'
    case ComponentMark.BoardBody:
      return 'board-body'
    case ComponentMark.BoardLead:
      return 'board-lead'
    case ComponentMark.MapPanel:
      return 'map-panel'
    case ComponentMark.MapCanvas:
      return 'map-canvas'
    case ComponentMark.MapControl:
      return 'map-control'
    case ComponentMark.PlaceBand:
      return 'place-band'
    case ComponentMark.UpdateMessage:
      return 'update-message'
    default:
      return never(mark)
  }
}

export function focusMarkOf(mark: FocusMark): { [focusAttribute]: string } {
  return { [focusAttribute]: focusMarkValue(mark) }
}

export function focusMarkSelector(mark: FocusMark): string {
  return `[${focusAttribute}="${focusMarkValue(mark)}"]`
}

export function componentMarkOf(mark: ComponentMark): { [componentAttribute]: string } {
  return { [componentAttribute]: componentMarkValue(mark) }
}

export function componentMarkSelector(mark: ComponentMark): string {
  return `[${componentAttribute}="${componentMarkValue(mark)}"]`
}
