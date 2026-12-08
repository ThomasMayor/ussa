import { type KnownTransportMode, knownTransportModes, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import type { ShownModesChange } from '../../src/modes/shown-modes-change.ts'
import { SettingsScreen } from '../../src/settings/settings-screen.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { heardNext } from '../support/board-states.ts'

const allButBoat: KnownTransportMode[] = [
  TransportMode.Bus,
  TransportMode.Tram,
  TransportMode.Train,
  TransportMode.CableTransport,
]

interface Rendered {
  onShownModesChange: ReturnType<typeof vi.fn<(change: ShownModesChange) => Promise<boolean>>>
  onReplaceActivation: ReturnType<typeof vi.fn<() => void>>
  onBack: ReturnType<typeof vi.fn<() => void>>
}

interface RenderOptions {
  shownModes?: readonly KnownTransportMode[]
  kept?: boolean
  arrival?: ArrivalKind
  returnTo?: ReturnTarget
}

function renderSettings({
  shownModes = knownTransportModes,
  kept = true,
  arrival = ArrivalKind.Opened,
  returnTo,
}: RenderOptions = {}): Rendered {
  const onShownModesChange = vi.fn<(change: ShownModesChange) => Promise<boolean>>(() => Promise.resolve(kept))
  const onBack = vi.fn<() => void>()
  const onReplaceActivation = vi.fn<() => void>()
  renderAnnounced(
    <SettingsScreen
      shownModes={shownModes}
      onShownModesChange={onShownModesChange}
      hiddenLines={[]}
      onShowLine={() => Promise.resolve(true)}
      onReplaceActivation={onReplaceActivation}
      onBack={onBack}
      arrival={arrival}
      returnTo={returnTo}
    />,
  )

  return { onShownModesChange, onReplaceActivation, onBack }
}

function modes(): HTMLElement {
  return screen.getByRole('group', { name: t('modes.filter') })
}

function toggle(label: string): HTMLElement {
  return within(modes()).getByRole('button', { name: label })
}

function chosenAfter(change: ShownModesChange | undefined, shown: readonly KnownTransportMode[]): KnownTransportMode[] {
  if (change === undefined) {
    throw new Error('No mode change')
  }

  return change(shown)
}

function notKeptStrip(): Element | null {
  return document.querySelector('.message-strip')
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Paramètres, the modes shown (FR-018, AS-5.2, 001 User Story 9)', () => {
  it('opens on its heading, under a header with the back control and the menu', () => {
    renderSettings()
    const heading = screen.getByRole('heading', { level: 1, name: t('settings.title') })

    expect(document.activeElement).toBe(heading)
    expect(screen.getByRole('button', { name: t('board.back') })).toBeDefined()
    expect(heading.closest('header')?.lastElementChild).toBe(screen.getByRole('button', { name: t('menu.open') }))
  })

  it('returns from a screen opened by its menu with the focus on the menu control', () => {
    renderSettings({ arrival: ArrivalKind.Returned, returnTo: { kind: ReturnTargetKind.Menu } })

    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('menu.open') }))
  })

  it('moves no focus when it is reloaded', () => {
    renderSettings({ arrival: ArrivalKind.Initial })

    expect(document.activeElement).toBe(document.body)
  })

  it('goes back through its back control', () => {
    const { onBack } = renderSettings()
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))

    expect(onBack).toHaveBeenCalledOnce()
  })

  it('shows each mode pressed or not, under the heading "Modes affichés" and its hint', () => {
    renderSettings({ shownModes: allButBoat })

    expect(screen.getByRole('heading', { level: 2, name: t('modes.filter') })).toBeDefined()
    expect(screen.getByText(t('settings.modes.hint'))).toBeDefined()
    expect(
      within(modes())
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-pressed')),
    ).toEqual(['true', 'true', 'true', 'false', 'true'])
  })

  it('turns a mode off, says which modes are hidden, and keeps no message when the phone keeps it', async () => {
    const { onShownModesChange } = renderSettings()
    fireEvent.click(toggle(t('mode.boat')))

    expect(chosenAfter(onShownModesChange.mock.calls[0]?.[0], knownTransportModes)).toEqual(allButBoat)
    expect(await heardNext()).toBe('Bateaux masqués.')
    expect(notKeptStrip()).toBeNull()
  })

  it('turns a hidden mode on again, and says every mode is shown', async () => {
    const { onShownModesChange } = renderSettings({ shownModes: allButBoat })
    fireEvent.click(toggle(t('mode.boat')))

    expect(chosenAfter(onShownModesChange.mock.calls[0]?.[0], allButBoat)).toEqual([...knownTransportModes])
    expect(await heardNext()).toBe('Tous les modes sont affichés.')
  })

  it('keeps the last mode on, and says it cannot be turned off (AS-9.4)', async () => {
    const { onShownModesChange } = renderSettings({ shownModes: [TransportMode.Tram] })

    expect(toggle(t('mode.tram')).getAttribute('aria-disabled')).toBe('true')
    expect(toggle(t('mode.bus')).getAttribute('aria-disabled')).toBeNull()

    fireEvent.click(toggle(t('mode.tram')))

    expect(onShownModesChange).not.toHaveBeenCalled()
    expect(await heardNext()).toBe('Au moins un mode reste affiché.')
  })

  it('says a choice the phone refused will not be kept, heard and shown under the modes, until the next choice (FR-007)', async () => {
    const { onShownModesChange } = renderSettings({ kept: false })
    await act(async () => {
      fireEvent.click(toggle(t('mode.boat')))
      await Promise.resolve()
    })

    expect(notKeptStrip()?.textContent).toBe(t('modes.notKept'))
    expect(await heardNext()).toBe('Bateaux masqués. Modes choisis pour cette fois : ils ne pourront pas être gardés.')

    onShownModesChange.mockResolvedValue(true)
    await act(async () => {
      fireEvent.click(toggle(t('mode.train')))
      await Promise.resolve()
    })

    expect(notKeptStrip()).toBeNull()
  })
})

describe('« Activation », the last section (006 FR-006a, evaluation rule 31)', () => {
  it('says what it is for and opens « Remplacer mon activation »', () => {
    const { onReplaceActivation } = renderSettings()
    const section = screen.getByRole('region', { name: t('settings.activation.title') })

    expect(section.parentElement?.lastElementChild).toBe(section)
    expect(within(section).getByText(t('settings.activation.hint'))).toBeDefined()

    fireEvent.click(within(section).getByRole('button', { name: t('settings.activation.replace') }))
    expect(onReplaceActivation).toHaveBeenCalledTimes(1)
  })

  it('takes the focus back to the entry after « Remplacer mon activation »', () => {
    renderSettings({ arrival: ArrivalKind.Returned, returnTo: { kind: ReturnTargetKind.ReplaceActivation } })

    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('settings.activation.replace') }))
  })
})
