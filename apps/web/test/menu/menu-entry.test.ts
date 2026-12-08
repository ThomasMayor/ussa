import { TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { ScreenKind, StartScreenWay } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import {
  MenuEntry,
  menuEntries,
  menuEntriesOf,
  menuEntryLabel,
  menuEntryOf,
  menuEntryScreen,
  MenuPick,
  menuPickOf,
  returnsToStart,
} from '../../src/menu/menu-entry.ts'

describe('MenuEntry (data-model.md Other closed sets: MenuEntry, FR-017)', () => {
  it('lists the five entries in the order of FR-017', () => {
    expect(menuEntries).toEqual([
      MenuEntry.Start,
      MenuEntry.Favourites,
      MenuEntry.Settings,
      MenuEntry.Help,
      MenuEntry.About,
    ])
  })

  it('adds « Enregistrer ma position » after Favoris where the screen offers it: six entries there, five elsewhere (003 B8)', () => {
    expect(menuEntriesOf(true)).toEqual([
      MenuEntry.Start,
      MenuEntry.Favourites,
      MenuEntry.SavePosition,
      MenuEntry.Settings,
      MenuEntry.Help,
      MenuEntry.About,
    ])
    expect(menuEntriesOf(false)).toEqual(menuEntries)
    expect(menuEntryLabel(MenuEntry.SavePosition)).toBe('Enregistrer ma position')
  })

  it('acts on the screen for « Enregistrer ma position », whatever screen is the current one', () => {
    expect(menuPickOf(MenuEntry.SavePosition, true, undefined)).toBe(MenuPick.ActsOnTheScreen)
    expect(menuPickOf(MenuEntry.SavePosition, true, MenuEntry.Settings)).toBe(MenuPick.ActsOnTheScreen)
    expect(menuPickOf(MenuEntry.SavePosition, false, undefined)).toBe(MenuPick.ClosesOnCardTitle)
  })

  it('names each entry by the title of its screen, and opens that screen', () => {
    expect(menuEntryLabel(MenuEntry.Start)).toBe(t('start.title'))
    expect(menuEntryLabel(MenuEntry.Favourites)).toBe(t('favourites.title'))
    expect(menuEntryLabel(MenuEntry.Settings)).toBe(t('settings.title'))
    expect(menuEntryScreen(MenuEntry.Favourites)).toEqual({ kind: ScreenKind.Favourites })
    expect(menuEntryScreen(MenuEntry.Settings)).toEqual({ kind: ScreenKind.Settings })
    expect(menuEntryLabel(MenuEntry.Help)).toBe(t('help.title'))
    expect(menuEntryLabel(MenuEntry.About)).toBe(t('about.title'))
    expect(menuEntryScreen(MenuEntry.Help)).toEqual({ kind: ScreenKind.Help })
    expect(menuEntryScreen(MenuEntry.About)).toEqual({ kind: ScreenKind.About })
  })

  it("returns to the root Start for Page d'accueil, never opening a second Start (FR-008c)", () => {
    expect(returnsToStart(MenuEntry.Start)).toBe(true)
    expect(returnsToStart(MenuEntry.Favourites)).toBe(false)
    expect(returnsToStart(MenuEntry.Settings)).toBe(false)
    expect(returnsToStart(MenuEntry.Help)).toBe(false)
    expect(returnsToStart(MenuEntry.About)).toBe(false)
  })

  it('knows the entry of the screen shown, and none for the boards and the search', () => {
    expect(menuEntryOf({ kind: ScreenKind.Settings })).toBe(MenuEntry.Settings)
    expect(menuEntryOf({ kind: ScreenKind.Start })).toBe(MenuEntry.Start)
    expect(menuEntryOf({ kind: ScreenKind.Favourites })).toBe(MenuEntry.Favourites)
    expect(menuEntryOf({ kind: ScreenKind.Help })).toBe(MenuEntry.Help)
    expect(menuEntryOf({ kind: ScreenKind.About })).toBe(MenuEntry.About)
    expect(menuEntryOf({ kind: ScreenKind.Board })).toBeUndefined()
    expect(menuEntryOf({ kind: ScreenKind.Search, query: '' })).toBeUndefined()
    expect(menuEntryOf({ kind: ScreenKind.ReplaceActivation })).toBeUndefined()
    expect(
      menuEntryOf({
        kind: ScreenKind.Stop,
        stopId: '8501008',
        stopName: 'Genève',
        stopModes: [TransportMode.Train],
        startWay: StartScreenWay.None,
      }),
    ).toBeUndefined()
  })

  it('opens an entry, or closes on its heading when its screen is the one shown', () => {
    expect(menuPickOf(MenuEntry.Settings, true, undefined)).toBe(MenuPick.OpensScreen)
    expect(menuPickOf(MenuEntry.Settings, true, MenuEntry.Settings)).toBe(MenuPick.ClosesOnHeading)
  })

  it("closes on the activation card for Page d'accueil, Favoris and Paramètres before the activation (research R8)", () => {
    expect(menuPickOf(MenuEntry.Start, false, undefined)).toBe(MenuPick.ClosesOnCardTitle)
    expect(menuPickOf(MenuEntry.Favourites, false, undefined)).toBe(MenuPick.ClosesOnCardTitle)
    expect(menuPickOf(MenuEntry.Settings, false, undefined)).toBe(MenuPick.ClosesOnCardTitle)
  })

  it('opens Aide and À propos before the activation too, and closes on the heading of the one shown (T118)', () => {
    expect(menuPickOf(MenuEntry.Help, false, undefined)).toBe(MenuPick.OpensScreen)
    expect(menuPickOf(MenuEntry.About, false, undefined)).toBe(MenuPick.OpensScreen)
    expect(menuPickOf(MenuEntry.Help, false, MenuEntry.Help)).toBe(MenuPick.ClosesOnHeading)
    expect(menuPickOf(MenuEntry.About, false, MenuEntry.Help)).toBe(MenuPick.OpensScreen)
  })
})
