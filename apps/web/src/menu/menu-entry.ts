import { never } from '@nearby-departures/core'
import { type Screen, ScreenKind } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'

export enum MenuEntry {
  Start = 'Start',
  Favourites = 'Favourites',
  SavePosition = 'SavePosition',
  Settings = 'Settings',
  Help = 'Help',
  About = 'About',
}

export type ScreenMenuEntry = Exclude<MenuEntry, MenuEntry.SavePosition>

export function menuEntriesOf(savesPosition: boolean): MenuEntry[] {
  return [
    MenuEntry.Start,
    MenuEntry.Favourites,
    ...(savesPosition ? [MenuEntry.SavePosition] : []),
    MenuEntry.Settings,
    MenuEntry.Help,
    MenuEntry.About,
  ]
}

export const menuEntries: readonly MenuEntry[] = menuEntriesOf(false)

export enum MenuPick {
  OpensScreen = 'OpensScreen',
  ClosesOnHeading = 'ClosesOnHeading',
  ClosesOnCardTitle = 'ClosesOnCardTitle',
  ActsOnTheScreen = 'ActsOnTheScreen',
}

export function menuEntryLabel(entry: MenuEntry): string {
  switch (entry) {
    case MenuEntry.Start:
      return t('start.title')
    case MenuEntry.Favourites:
      return t('favourites.title')
    case MenuEntry.SavePosition:
      return t('menu.savePosition')
    case MenuEntry.Settings:
      return t('settings.title')
    case MenuEntry.Help:
      return t('help.title')
    case MenuEntry.About:
      return t('about.title')
    default:
      return never(entry)
  }
}

export function menuEntryScreen(entry: ScreenMenuEntry): Screen {
  switch (entry) {
    case MenuEntry.Start:
      return { kind: ScreenKind.Start }
    case MenuEntry.Favourites:
      return { kind: ScreenKind.Favourites }
    case MenuEntry.Settings:
      return { kind: ScreenKind.Settings }
    case MenuEntry.Help:
      return { kind: ScreenKind.Help }
    case MenuEntry.About:
      return { kind: ScreenKind.About }
    default:
      return never(entry)
  }
}

export function menuEntryOf(screen: Screen): ScreenMenuEntry | undefined {
  switch (screen.kind) {
    case ScreenKind.Start:
      return MenuEntry.Start
    case ScreenKind.Favourites:
      return MenuEntry.Favourites
    case ScreenKind.Settings:
      return MenuEntry.Settings
    case ScreenKind.Help:
      return MenuEntry.Help
    case ScreenKind.About:
      return MenuEntry.About
    case ScreenKind.Board:
    case ScreenKind.Search:
    case ScreenKind.Stop:
    case ScreenKind.Line:
    case ScreenKind.ReplaceActivation:
      return undefined
    default:
      return never(screen)
  }
}

function opensBeforeActivation(entry: MenuEntry): boolean {
  switch (entry) {
    case MenuEntry.Start:
    case MenuEntry.Favourites:
    case MenuEntry.SavePosition:
    case MenuEntry.Settings:
      return false
    case MenuEntry.Help:
    case MenuEntry.About:
      return true
    default:
      return never(entry)
  }
}

export function menuPickOf(entry: MenuEntry, activated: boolean, current: MenuEntry | undefined): MenuPick {
  if (!activated && !opensBeforeActivation(entry)) {
    return MenuPick.ClosesOnCardTitle
  }

  if (entry === MenuEntry.SavePosition) {
    return MenuPick.ActsOnTheScreen
  }

  return entry === current ? MenuPick.ClosesOnHeading : MenuPick.OpensScreen
}

export function returnsToStart(entry: ScreenMenuEntry): boolean {
  return entry === MenuEntry.Start
}
