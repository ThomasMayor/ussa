import { knownTransportModeSchema, lineColourSchema, transportModeSchema } from '@nearby-departures/core'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as z from 'zod/mini'

export enum ScreenKind {
  Board = 'Board',
  Search = 'Search',
  Stop = 'Stop',
  Settings = 'Settings',
  Start = 'Start',
  Favourites = 'Favourites',
  Help = 'Help',
  About = 'About',
  Line = 'Line',
  ReplaceActivation = 'ReplaceActivation',
}

export enum LineOrigin {
  Nearby = 'Nearby',
  Stop = 'Stop',
}

export enum ArrivalKind {
  Initial = 'Initial',
  Opened = 'Opened',
  Returned = 'Returned',
}

export enum ReturnTargetKind {
  HeaderSearch = 'HeaderSearch',
  StateSearch = 'StateSearch',
  StopSearch = 'StopSearch',
  StartSearch = 'StartSearch',
  Result = 'Result',
  Menu = 'Menu',
  NearbyChoice = 'NearbyChoice',
  Favourite = 'Favourite',
  Place = 'Place',
  Row = 'Row',
  MapMarker = 'MapMarker',
  ReplaceActivation = 'ReplaceActivation',
}

export enum StartScreenWay {
  Back = 'Back',
  OwnControl = 'OwnControl',
  None = 'None',
}

export enum Overlay {
  Menu = 'Menu',
  Scan = 'Scan',
}

const pairsSchema = z.array(z.string()).check(z.minLength(1))

const lineOriginSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal(LineOrigin.Nearby) }),
  z.object({ kind: z.literal(LineOrigin.Stop), stopId: z.string() }),
])

const returnTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal(ReturnTargetKind.HeaderSearch) }),
  z.object({ kind: z.literal(ReturnTargetKind.StateSearch) }),
  z.object({ kind: z.literal(ReturnTargetKind.StopSearch) }),
  z.object({ kind: z.literal(ReturnTargetKind.StartSearch) }),
  z.object({ kind: z.literal(ReturnTargetKind.Result), stopId: z.string() }),
  z.object({ kind: z.literal(ReturnTargetKind.Menu) }),
  z.object({ kind: z.literal(ReturnTargetKind.NearbyChoice) }),
  z.object({ kind: z.literal(ReturnTargetKind.Favourite), stopId: z.string() }),
  z.object({ kind: z.literal(ReturnTargetKind.Place), placeId: z.string() }),
  z.object({ kind: z.literal(ReturnTargetKind.Row), pairs: pairsSchema, stopId: z.string() }),
  z.object({ kind: z.literal(ReturnTargetKind.MapMarker) }),
  z.object({ kind: z.literal(ReturnTargetKind.ReplaceActivation) }),
])

export type ReturnTarget = z.infer<typeof returnTargetSchema>

const screenSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal(ScreenKind.Board),
    placeId: z.optional(z.uuid()),
    startWay: z.optional(z.enum(StartScreenWay)),
    returnTo: z.optional(returnTargetSchema),
  }),
  z.object({ kind: z.literal(ScreenKind.Search), query: z.string(), returnTo: z.optional(returnTargetSchema) }),
  z.object({
    kind: z.literal(ScreenKind.Stop),
    stopId: z.string(),
    stopName: z.string(),
    stopModes: z.array(transportModeSchema).check(z.minLength(1)),
    startWay: z.enum(StartScreenWay),
    returnTo: z.optional(returnTargetSchema),
  }),
  z.object({ kind: z.literal(ScreenKind.Settings), returnTo: z.optional(returnTargetSchema) }),
  z.object({ kind: z.literal(ScreenKind.Start), returnTo: z.optional(returnTargetSchema) }),
  z.object({ kind: z.literal(ScreenKind.Favourites), returnTo: z.optional(returnTargetSchema) }),
  z.object({ kind: z.literal(ScreenKind.Help), returnTo: z.optional(returnTargetSchema) }),
  z.object({ kind: z.literal(ScreenKind.About), returnTo: z.optional(returnTargetSchema) }),
  z.object({
    kind: z.literal(ScreenKind.Line),
    origin: lineOriginSchema,
    pairs: pairsSchema,
    stopIds: z.array(z.string()).check(z.minLength(1)),
    title: z.string(),
    titleDestinationId: z.string(),
    mode: knownTransportModeSchema,
    lineCode: z.string(),
    lineColour: z.optional(lineColourSchema),
    returnTo: z.optional(returnTargetSchema),
  }),
  z.object({ kind: z.literal(ScreenKind.ReplaceActivation), returnTo: z.optional(returnTargetSchema) }),
])

export type Screen = z.infer<typeof screenSchema>

export type StopScreen = Extract<Screen, { kind: ScreenKind.Stop }>

export type BoardScreenEntry = Extract<Screen, { kind: ScreenKind.Board }>

export type LineScreenEntry = Extract<Screen, { kind: ScreenKind.Line }>

function startDepthOf(overlay: Overlay | undefined): number {
  return overlay === undefined ? 0 : 1
}

const historyEntrySchema = z
  .object({
    screen: screenSchema,
    depth: z.int().check(z.gte(0)),
    overlay: z.optional(z.enum(Overlay)),
  })
  .check(
    z.refine((entry) => entry.overlay === undefined || entry.depth >= 1),
    z.refine((entry) => entry.screen.kind !== ScreenKind.Start || entry.depth === startDepthOf(entry.overlay)),
  )

export type HistoryEntry = z.infer<typeof historyEntrySchema>

export function historyEntryOf(state: unknown): HistoryEntry | undefined {
  const parsed = historyEntrySchema.safeParse(state)

  return parsed.success ? parsed.data : undefined
}

export interface Launch {
  activated: boolean
  screen: Screen
  startReturnTo: ReturnTarget
}

function rootEntryOf(activated: boolean): HistoryEntry {
  return { screen: activated ? { kind: ScreenKind.Start } : { kind: ScreenKind.Board }, depth: 0 }
}

function readEntryOf(state: unknown, activated: boolean): HistoryEntry | undefined {
  const entry = historyEntryOf(state)
  const misplacedRoot = activated && entry?.depth === 0 && entry.screen.kind !== ScreenKind.Start

  return misplacedRoot ? undefined : entry
}

function reloadedEntryOf(state: unknown, activated: boolean): HistoryEntry | undefined {
  const entry = readEntryOf(state, activated)

  if (entry === undefined || entry.screen.kind === ScreenKind.Line) {
    return undefined
  }

  return { screen: entry.screen, depth: entry.screen.kind === ScreenKind.Start ? 0 : entry.depth }
}

function launchEntryOf({ activated, screen }: Launch): HistoryEntry {
  return activated ? { screen, depth: 1 } : rootEntryOf(false)
}

function enterHistory(launch: Launch): HistoryEntry {
  const reloaded = reloadedEntryOf(window.history.state, launch.activated)

  if (reloaded !== undefined) {
    window.history.replaceState(reloaded, '')
    return reloaded
  }

  if (!launch.activated) {
    window.history.replaceState(rootEntryOf(false), '')
    return rootEntryOf(false)
  }

  const launched = launchEntryOf(launch)
  window.history.replaceState({ screen: { kind: ScreenKind.Start, returnTo: launch.startReturnTo }, depth: 0 }, '')
  window.history.pushState(launched, '')
  return launched
}

function withReturnTo(entry: HistoryEntry, returnTo: ReturnTarget): HistoryEntry {
  return { ...entry, screen: { ...entry.screen, returnTo } }
}

export interface ScreenHistory {
  screen: Screen
  arrival: ArrivalKind
  overlay: Overlay | undefined
  open: (screen: Screen, returnTo: ReturnTarget) => void
  replace: (screen: Screen) => void
  back: () => void
  openMenu: () => void
  closeMenu: () => void
  openScan: () => boolean
  closeScan: () => void
  openFromMenu: (screen: Screen) => void
  openStart: () => void
  backToStart: () => void
}

interface ShownEntry {
  entry: HistoryEntry
  arrival: ArrivalKind
}

function arrivalAfterPop(shown: ShownEntry, popped: HistoryEntry, direct: boolean): ArrivalKind {
  const closesTheOverlay =
    shown.entry.overlay !== undefined && popped.overlay === undefined && popped.screen.kind === shown.entry.screen.kind

  if (closesTheOverlay) {
    return shown.arrival
  }

  return direct && popped.screen.kind === ScreenKind.Start ? ArrivalKind.Opened : ArrivalKind.Returned
}

export function useScreenHistory(launch: Launch): ScreenHistory {
  const [shown, setShown] = useState<ShownEntry>(() => ({ entry: enterHistory(launch), arrival: ArrivalKind.Initial }))
  const traversingRef = useRef(false)
  const directRef = useRef(false)
  const { activated } = launch
  const { entry } = shown

  useEffect(() => {
    function onPopState(event: PopStateEvent): void {
      traversingRef.current = false
      const direct = directRef.current
      directRef.current = false
      const popped = readEntryOf(event.state, activated)

      if (popped === undefined) {
        window.history.replaceState(rootEntryOf(activated), '')
      }

      setShown((current) => {
        const next = popped ?? rootEntryOf(activated)

        return { entry: next, arrival: arrivalAfterPop(current, next, direct) }
      })
    }

    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
    }
  }, [activated])

  const traverseBack = () => {
    if (traversingRef.current) {
      return
    }

    traversingRef.current = true
    window.history.back()
  }

  const openOverlay = (overlay: Overlay, below: HistoryEntry): boolean => {
    if (traversingRef.current || entry.overlay !== undefined) {
      return false
    }

    const overlaid: HistoryEntry = { screen: below.screen, depth: entry.depth + 1, overlay }
    window.history.replaceState(below, '')
    window.history.pushState(overlaid, '')
    setShown((current) => ({ ...current, entry: overlaid }))

    return true
  }

  const closeOverlay = () => {
    if (entry.overlay !== undefined) {
      traverseBack()
    }
  }

  return {
    screen: entry.screen,
    arrival: shown.arrival,
    overlay: entry.overlay,
    open: (screen, returnTo) => {
      if (traversingRef.current || entry.overlay !== undefined) {
        return
      }

      const opened: HistoryEntry = { screen, depth: entry.depth + 1 }
      window.history.replaceState(withReturnTo(entry, returnTo), '')
      window.history.pushState(opened, '')
      setShown({ entry: opened, arrival: ArrivalKind.Opened })
    },
    replace: (screen) => {
      const replaced: HistoryEntry = { ...entry, screen }
      window.history.replaceState(replaced, '')
      setShown((current) => ({ ...current, entry: replaced }))
    },
    back: traverseBack,
    openMenu: () => {
      openOverlay(Overlay.Menu, withReturnTo(entry, { kind: ReturnTargetKind.Menu }))
    },
    closeMenu: closeOverlay,
    openScan: () => openOverlay(Overlay.Scan, entry),
    closeScan: closeOverlay,
    openFromMenu: (screen) => {
      if (traversingRef.current || entry.overlay === undefined) {
        return
      }

      const opened: HistoryEntry = { screen, depth: entry.depth }
      window.history.replaceState(opened, '')
      setShown({ entry: opened, arrival: ArrivalKind.Opened })
    },
    openStart: () => {
      if (traversingRef.current || entry.depth === 0) {
        return
      }

      directRef.current = true
      traversingRef.current = true
      window.history.go(-entry.depth)
    },
    backToStart: () => {
      if (traversingRef.current || entry.depth === 0) {
        return
      }

      traversingRef.current = true
      window.history.go(-entry.depth)
    },
  }
}
