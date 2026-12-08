import { never } from '@nearby-departures/core'
import { type ComponentChildren, createContext } from 'preact'
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { FavouritesIcon, HomeIcon, SettingsIcon, HelpIcon, InfoIcon, PinAddIcon } from '../ui/icons.tsx'
import { useInertParts } from '../ui/inert-parts.ts'
import { MenuEntry, menuEntries, menuEntriesOf, menuEntryLabel, MenuPick, type ScreenMenuEntry } from './menu-entry.ts'
import {
  ComponentMark,
  componentMarkOf,
  componentMarkSelector,
  FocusMark,
  focusMarkOf,
  focusMarkSelector,
} from '../ui/dom-marks.ts'

const menuPanelId = 'app-menu'
const menuControlSelector = focusMarkSelector(FocusMark.Menu)

type ScreenAction = () => void

interface AppMenu {
  open: boolean
  toggle: () => void
  offerSavePosition: (action: ScreenAction | undefined) => void
}

const closedMenu: AppMenu = { open: false, toggle: () => undefined, offerSavePosition: () => undefined }

const AppMenuContext = createContext<AppMenu>(closedMenu)

export function WithoutAppMenu({ children }: { children: ComponentChildren }) {
  return <AppMenuContext.Provider value={closedMenu}>{children}</AppMenuContext.Provider>
}

export function useMenuOpen(): boolean {
  return useContext(AppMenuContext).open
}

export function MenuControl() {
  const { open, toggle } = useContext(AppMenuContext)

  return (
    <button
      type="button"
      className={open ? 'icon-button menu-control menu-control-open' : 'icon-button menu-control'}
      aria-label={t('menu.open')}
      aria-expanded={open}
      aria-controls={menuPanelId}
      {...focusMarkOf(FocusMark.Menu)}
      onClick={toggle}
    >
      <span className="menu-bars" aria-hidden="true">
        <span className="menu-bar menu-bar-top" />
        <span className="menu-bar menu-bar-middle" />
        <span className="menu-bar menu-bar-bottom" />
      </span>
    </button>
  )
}

export function useMenuSavePosition(action: ScreenAction | undefined): void {
  const { offerSavePosition } = useContext(AppMenuContext)
  const latestRef = useRef(action)
  const offered = action !== undefined

  useLayoutEffect(() => {
    latestRef.current = action
  }, [action])

  useEffect(() => {
    if (!offered) {
      return
    }

    offerSavePosition(() => {
      latestRef.current?.()
    })

    return () => {
      offerSavePosition(undefined)
    }
  }, [offered, offerSavePosition])
}

function MenuEntryIcon({ entry }: { entry: MenuEntry }) {
  switch (entry) {
    case MenuEntry.Start:
      return <HomeIcon size={24} />
    case MenuEntry.Favourites:
      return <FavouritesIcon size={24} />
    case MenuEntry.SavePosition:
      return <PinAddIcon size={24} />
    case MenuEntry.Settings:
      return <SettingsIcon size={24} />
    case MenuEntry.Help:
      return <HelpIcon size={24} />
    case MenuEntry.About:
      return <InfoIcon size={24} />
    default:
      return never(entry)
  }
}

function closeFocusSelector(pick: MenuPick): string | undefined {
  switch (pick) {
    case MenuPick.OpensScreen:
      return undefined
    case MenuPick.ClosesOnHeading:
      return focusMarkSelector(FocusMark.Heading)
    case MenuPick.ClosesOnCardTitle:
      return focusMarkSelector(FocusMark.Title)
    case MenuPick.ActsOnTheScreen:
      return undefined
    default:
      return never(pick)
  }
}

function inertPartsOf(shell: HTMLElement): Element[] {
  return [...shell.querySelectorAll(`:scope > ${componentMarkSelector(ComponentMark.Screen)}`)].flatMap((screen) =>
    [...screen.children].flatMap((part) => {
      if (!part.matches(componentMarkSelector(ComponentMark.ScreenHeader))) {
        return [part]
      }

      return [...part.children].filter((control) => !holdsTheMenuControl(control))
    }),
  )
}

function holdsTheMenuControl(element: Element): boolean {
  return element.matches(menuControlSelector) || element.querySelector(menuControlSelector) !== null
}

function menuHeaderOf(shell: HTMLElement): HTMLElement | null {
  return (
    shell.querySelector(menuControlSelector)?.closest<HTMLElement>(componentMarkSelector(ComponentMark.ScreenHeader)) ??
    null
  )
}

function usePanelTop(shell: HTMLElement | null, open: boolean): number {
  const [top, setTop] = useState(0)

  useLayoutEffect(() => {
    if (!open || shell === null) {
      return
    }

    let observed: HTMLElement | null = null
    const resizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)

    function measure(): void {
      if (shell === null) {
        return
      }

      const header = menuHeaderOf(shell)
      if (header !== observed) {
        if (observed !== null) {
          resizes?.unobserve(observed)
        }

        if (header !== null) {
          resizes?.observe(header)
        }

        observed = header
      }

      if (header !== null) {
        setTop(header.getBoundingClientRect().bottom - shell.getBoundingClientRect().top)
      }
    }

    measure()
    const swaps = new MutationObserver(measure)
    swaps.observe(shell, { childList: true, subtree: true })

    return () => {
      swaps.disconnect()
      resizes?.disconnect()
    }
  }, [shell, open])

  return top
}

export function MenuEntries({
  entries = menuEntries,
  current,
  onPick,
}: {
  entries?: readonly MenuEntry[]
  current: MenuEntry | undefined
  onPick: (entry: MenuEntry) => void
}) {
  return (
    <ul className="app-menu-entries">
      {entries.map((entry) => (
        <li key={entry}>
          <button
            type="button"
            className={entry === current ? 'app-menu-entry app-menu-entry-current' : 'app-menu-entry'}
            aria-current={entry === current ? 'page' : undefined}
            {...componentMarkOf(ComponentMark.MenuEntry)}
            onClick={() => {
              onPick(entry)
            }}
          >
            <MenuEntryIcon entry={entry} />
            <span className="app-menu-entry-label">{menuEntryLabel(entry)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export interface AppMenuProviderProps {
  open: boolean
  current: MenuEntry | undefined
  onOpen: () => void
  onClose: () => void
  pickOf: (entry: MenuEntry) => MenuPick
  onOpenEntry: (entry: ScreenMenuEntry) => void
  onCloseToCard: () => void
  children: ComponentChildren
}

export function AppMenuProvider({
  open,
  current,
  onOpen,
  onClose,
  pickOf,
  onOpenEntry,
  onCloseToCard,
  children,
}: AppMenuProviderProps) {
  const [shell, setShell] = useState<HTMLElement | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  const wasOpenRef = useRef(open)
  const focusAfterCloseRef = useRef<string | undefined>(menuControlSelector)
  const savePositionRef = useRef<ScreenAction | undefined>(undefined)
  const actsAfterCloseRef = useRef(false)
  const [savesPosition, setSavesPosition] = useState(false)
  const offerSavePosition = useCallback((action: ScreenAction | undefined) => {
    savePositionRef.current = action
    setSavesPosition(action !== undefined)
  }, [])
  const top = usePanelTop(shell, open)
  useInertParts(open ? shell : null, inertPartsOf)

  useLayoutEffect(() => {
    if (open === wasOpenRef.current) {
      return
    }

    wasOpenRef.current = open
    if (open) {
      focusAfterCloseRef.current = menuControlSelector
      panelRef.current?.querySelector<HTMLElement>(componentMarkSelector(ComponentMark.MenuEntry))?.focus()
      return
    }

    const selector = focusAfterCloseRef.current
    if (selector !== undefined) {
      shell?.querySelector<HTMLElement>(selector)?.focus()
    }

    if (actsAfterCloseRef.current) {
      actsAfterCloseRef.current = false
      savePositionRef.current?.()
    }
  }, [open, shell])

  useLayoutEffect(() => {
    if (!open) {
      return
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  const pick = (entry: MenuEntry) => {
    const outcome = pickOf(entry)
    focusAfterCloseRef.current = closeFocusSelector(outcome)

    if (entry === MenuEntry.SavePosition) {
      actsAfterCloseRef.current = outcome === MenuPick.ActsOnTheScreen
      onClose()
      return
    }

    switch (outcome) {
      case MenuPick.OpensScreen:
        onOpenEntry(entry)
        return
      case MenuPick.ActsOnTheScreen:
        return
      case MenuPick.ClosesOnHeading:
        onClose()
        return
      case MenuPick.ClosesOnCardTitle:
        onCloseToCard()
        return
      default:
        return never(outcome)
    }
  }

  return (
    <AppMenuContext.Provider value={{ open, toggle: open ? onClose : onOpen, offerSavePosition }}>
      <div className="app-shell" ref={setShell}>
        {children}
        {open ? (
          <nav id={menuPanelId} className="app-menu" aria-label={t('menu.open')} ref={panelRef} style={{ top }}>
            <MenuEntries entries={menuEntriesOf(savesPosition)} current={current} onPick={pick} />
          </nav>
        ) : null}
      </div>
    </AppMenuContext.Provider>
  )
}
