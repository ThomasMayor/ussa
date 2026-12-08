import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type Launch,
  Overlay,
  ReturnTargetKind,
  ScreenKind,
  useScreenHistory,
} from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { AppMenuProvider, MenuControl, useMenuSavePosition } from '../../src/menu/app-menu.tsx'
import { MenuEntry, menuEntryScreen, MenuPick, menuPickOf } from '../../src/menu/menu-entry.ts'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../../src/ui/dom-marks.ts'

const rootBoardLaunch: Launch = {
  activated: false,
  screen: { kind: ScreenKind.Board },
  startReturnTo: { kind: ReturnTargetKind.NearbyChoice },
}

interface HarnessProps {
  current?: MenuEntry
  pick?: MenuPick
  onOpenEntry?: (entry: MenuEntry) => void
  savePosition?: (() => void) | undefined
}

function SavesPosition({ action }: { action: (() => void) | undefined }) {
  useMenuSavePosition(action)

  return null
}

function Harness({ current, pick, onOpenEntry = () => undefined, savePosition }: HarnessProps) {
  const history = useScreenHistory(rootBoardLaunch)

  return (
    <AppMenuProvider
      open={history.overlay === Overlay.Menu}
      current={current}
      onOpen={history.openMenu}
      onClose={history.closeMenu}
      onCloseToCard={history.closeMenu}
      pickOf={(entry) => pick ?? menuPickOf(entry, true, current)}
      onOpenEntry={(entry) => {
        onOpenEntry(entry)
        history.openFromMenu(menuEntryScreen(entry))
      }}
    >
      <main {...componentMarkOf(ComponentMark.Screen)}>
        <header {...componentMarkOf(ComponentMark.ScreenHeader)}>
          <button type="button">{t('search.placeholder')}</button>
          <h1 tabIndex={-1} {...focusMarkOf(FocusMark.Heading)}>
            {t('settings.title')}
          </h1>
          <MenuControl />
        </header>
        <SavesPosition action={savePosition} />
        <p className="board-notice">{t('board.viewNotKept')}</p>
        <ul aria-label={t('board.departures')}>
          <li>
            <button type="button">{t('board.refresh', { status: t('board.live') })}</button>
          </li>
        </ul>
      </main>
    </AppMenuProvider>
  )
}

function menuControl(): HTMLElement {
  return screen.getByRole('button', { name: t('menu.open') })
}

function menuPanel(): HTMLElement | null {
  return screen.queryByRole('navigation', { name: t('menu.open') })
}

function inertParts(): string[] {
  return [...document.querySelectorAll('[inert]')].map((element) => element.tagName)
}

async function openTheMenu(): Promise<void> {
  await act(() => {
    fireEvent.click(menuControl())
  })
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(() => {
  cleanup()
})

describe('the app menu (FR-017, AS-5.1, research R9)', () => {
  it('opens from its control, whose state says it, and puts the focus on its first entry', async () => {
    render(<Harness />)

    expect(menuControl().getAttribute('aria-expanded')).toBe('false')
    expect(menuPanel()).toBeNull()

    await openTheMenu()

    expect(menuControl().getAttribute('aria-expanded')).toBe('true')
    expect(menuControl().getAttribute('aria-controls')).toBe(menuPanel()?.id)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('start.title') }))
  })

  it('makes the screen below and every other header control inert while it is open (evaluation rule 10)', async () => {
    render(<Harness />)
    await openTheMenu()

    expect(inertParts()).toEqual(['BUTTON', 'H1', 'P', 'UL'])
    expect(menuControl().closest('[inert]')).toBeNull()
    expect(menuPanel()?.closest('[inert]')).toBeNull()
  })

  it('makes inert what the screen adds while the menu is open, and frees it all once closed', async () => {
    render(<Harness />)
    await openTheMenu()
    const banner = document.createElement('div')
    await act(async () => {
      document.querySelector('main')?.append(banner)
      await Promise.resolve()
    })

    expect(banner.hasAttribute('inert')).toBe(true)

    await act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })
    expect(inertParts()).toEqual([])
  })

  it.each([
    [
      'Escape',
      () => {
        fireEvent.keyDown(document, { key: 'Escape' })
      },
    ],
    [
      'its close control (the cross)',
      () => {
        fireEvent.click(menuControl())
      },
    ],
    [
      'back',
      () => {
        window.history.back()
      },
    ],
  ])('closes without a choice by %s, the focus back on its control', async (_way, close) => {
    render(<Harness />)
    await openTheMenu()

    await act(() => {
      close()
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })

    expect(menuControl().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(menuControl())
  })

  it('marks the entry of the screen shown as the current page', async () => {
    render(<Harness current={MenuEntry.Settings} />)
    await openTheMenu()

    expect(screen.getByRole('button', { name: t('settings.title') }).getAttribute('aria-current')).toBe('page')
  })

  it('leaves the other entries without a current mark', async () => {
    render(<Harness />)
    await openTheMenu()

    expect(screen.getByRole('button', { name: t('settings.title') }).getAttribute('aria-current')).toBeNull()
  })

  it('opens the screen of a picked entry, leaving its focus to that screen', async () => {
    const onOpenEntry = vi.fn<(entry: MenuEntry) => void>()
    render(<Harness onOpenEntry={onOpenEntry} />)
    await openTheMenu()

    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))
    })

    expect(onOpenEntry).toHaveBeenCalledExactlyOnceWith(MenuEntry.Settings)
    expect(menuPanel()).toBeNull()
    expect(document.activeElement).not.toBe(menuControl())
  })

  it('closes on the heading when the entry picked is the screen shown', async () => {
    render(<Harness current={MenuEntry.Settings} pick={MenuPick.ClosesOnHeading} />)
    await openTheMenu()

    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it('returns the focus to its control on the next close without a choice, after a close on the heading', async () => {
    render(<Harness current={MenuEntry.Settings} pick={MenuPick.ClosesOnHeading} />)
    await openTheMenu()
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })
    await openTheMenu()

    await act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })

    expect(document.activeElement).toBe(menuControl())
  })
})

describe('« Enregistrer ma position » in the menu (003 FR-011a, decision B8, rule 26)', () => {
  function entryLabels(): (string | null)[] {
    return [...(menuPanel()?.querySelectorAll('button') ?? [])].map((entry) => entry.textContent)
  }

  it('lists five entries on a screen that does not offer it', async () => {
    render(<Harness />)
    await openTheMenu()

    expect(entryLabels()).toHaveLength(5)
    expect(entryLabels()).not.toContain(t('menu.savePosition'))
  })

  it('lists it after Favoris, a sixth entry, on a screen that offers it', async () => {
    render(<Harness savePosition={vi.fn()} />)
    await openTheMenu()

    expect(entryLabels()).toEqual([
      t('start.title'),
      t('favourites.title'),
      t('menu.savePosition'),
      t('settings.title'),
      t('help.title'),
      t('about.title'),
    ])
  })

  it('closes the menu, then acts on the screen, once, and opens no screen', async () => {
    const onOpenEntry = vi.fn<(entry: MenuEntry) => void>()
    const seenAtTheAction: { panel: boolean; inert: number }[] = []
    const savePosition = vi.fn(() => {
      seenAtTheAction.push({ panel: menuPanel() !== null, inert: inertParts().length })
    })
    render(<Harness savePosition={savePosition} onOpenEntry={onOpenEntry} />)
    await openTheMenu()

    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: t('menu.savePosition') }))
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })

    expect(seenAtTheAction).toEqual([{ panel: false, inert: 0 }])
    expect(onOpenEntry).not.toHaveBeenCalled()
    expect(document.activeElement).not.toBe(menuControl())
  })

  it('acts no more when the menu is closed again without a choice', async () => {
    const savePosition = vi.fn()
    render(<Harness savePosition={savePosition} />)
    await openTheMenu()
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: t('menu.savePosition') }))
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })

    await openTheMenu()
    await act(() => {
      fireEvent.click(menuControl())
    })
    await waitFor(() => {
      expect(menuPanel()).toBeNull()
    })

    expect(savePosition).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(menuControl())
  })

  it('runs the action the screen offers now, not the one it offered when the menu opened', async () => {
    const first = vi.fn()
    const latest = vi.fn()
    const { rerender } = render(<Harness savePosition={first} />)
    await openTheMenu()
    rerender(<Harness savePosition={latest} />)

    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: t('menu.savePosition') }))
    })
    await waitFor(() => {
      expect(latest).toHaveBeenCalledTimes(1)
    })

    expect(first).not.toHaveBeenCalled()
  })

  it('takes the entry away as soon as the screen offers it no more', async () => {
    const { rerender } = render(<Harness savePosition={vi.fn()} />)
    await openTheMenu()
    expect(entryLabels()).toHaveLength(6)

    rerender(<Harness savePosition={undefined} />)

    await waitFor(() => {
      expect(entryLabels()).toHaveLength(5)
    })
  })
})
