import { type ClientStore, defaultClientStore, type HiddenLine, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { ArrivalKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { SettingsScreen } from '../../src/settings/settings-screen.tsx'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { useClientStore } from '../../src/storage/use-client-store.ts'
import { ScreenMessageProvider } from '../../src/ui/screen-message.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { nextFrame } from '../support/frames.ts'

const tram14: HiddenLine = { lineIds: ['ojp:tpg:14'], lineCode: '14', mode: TransportMode.Tram }
const tram12: HiddenLine = { lineIds: ['ojp:tpg:12'], lineCode: '12', mode: TransportMode.Tram }
const bus3: HiddenLine = { lineIds: ['ojp:tpg:3:a', 'ojp:tpg:3:b'], lineCode: '3', mode: TransportMode.Bus }
const bus10: HiddenLine = { lineIds: ['ojp:tpg:10'], lineCode: '10', mode: TransportMode.Bus }

function storeWith(hiddenLines: HiddenLine[]): ClientStore {
  return { ...defaultClientStore(), hiddenLines }
}

function Settings({ storage }: { storage: ClientStorage }) {
  const { snapshot, update } = useClientStore(storage)

  return (
    <ScreenMessageProvider screenKey="settings">
      <SettingsScreen
        shownModes={snapshot.shownModes}
        onShownModesChange={() => Promise.resolve(true)}
        hiddenLines={snapshot.hiddenLines}
        onShowLine={(line) =>
          update((store) => ({
            ...store,
            hiddenLines: store.hiddenLines.filter((kept) => kept.lineCode !== line.lineCode),
          }))
        }
        onReplaceActivation={() => undefined}
        onBack={() => undefined}
        arrival={ArrivalKind.Opened}
        returnTo={undefined}
      />
    </ScreenMessageProvider>
  )
}

function renderSettings(storage: ClientStorage): ClientStorage {
  renderAnnounced(<Settings storage={storage} />)

  return storage
}

function linesHeading(): HTMLElement {
  return screen.getByRole('heading', { level: 2, name: t('settings.lines.title') })
}

function linesSection(): HTMLElement {
  return screen.getByRole('region', { name: t('settings.lines.title') })
}

function listedLines(): string[] {
  return within(linesSection())
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.hidden-line-label')?.textContent ?? '')
}

function showControl(line: string, mode: string): HTMLElement {
  return screen.getByRole('button', { name: t('settings.lines.showName', { line, mode }) })
}

async function tap(element: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(element)
    await Promise.resolve()
  })
  await nextFrame()
}

function heard(): string {
  return screen.getByRole('status').textContent.trim()
}

afterEach(() => {
  cleanup()
})

describe('Paramètres, the hidden lines (FR-023, AS-6.4, AS-6.5, SC-008)', () => {
  it('lists every hidden line by mode and code, sorted by mode then line, under the heading "Lignes masquées"', () => {
    renderSettings(memoryClientStorage(storeWith([tram14, bus10, tram12, bus3])))

    expect(linesHeading()).toBeDefined()
    expect(listedLines()).toEqual(['Bus 3', 'Bus 10', 'Tram 12', 'Tram 14'])
    expect(showControl('14', t('mode.tram')).textContent).toBe(t('settings.lines.show'))
  })

  it('lists a hidden line that has no departure around the rider today, since it comes from the phone only', () => {
    renderSettings(memoryClientStorage(storeWith([tram14])))

    expect(listedLines()).toEqual(['Tram 14'])
  })

  it('shows a line again: its record leaves the phone, the focus goes to the heading, and it is heard', async () => {
    const storage = renderSettings(memoryClientStorage(storeWith([tram14, bus3])))
    await tap(showControl('14', t('mode.tram')))

    expect(storage.read().hiddenLines).toEqual([bus3])
    expect(listedLines()).toEqual(['Bus 3'])
    expect(document.activeElement).toBe(linesHeading())
    expect(heard()).toBe('Ligne 14 réaffichée.')
  })

  it('says there is no hidden line, and how to hide one, once the last one is shown again', async () => {
    renderSettings(memoryClientStorage(storeWith([tram14])))
    await tap(showControl('14', t('mode.tram')))

    expect(within(linesSection()).queryByRole('list')).toBeNull()
    expect(linesSection().querySelector('.settings-hint')?.textContent).toBe(t('settings.lines.empty'))
    expect(document.activeElement).toBe(linesHeading())
  })

  it('says there is no hidden line when none is hidden', () => {
    renderSettings(memoryClientStorage(storeWith([])))

    expect(linesSection().querySelector('.settings-hint')?.textContent).toBe(t('settings.lines.empty'))
  })

  it('keeps a line the phone refused to show again listed, moves no focus, and says so, heard and shown (FR-007)', async () => {
    const storage = renderSettings(refusingClientStorage(storeWith([tram14])))
    const control = showControl('14', t('mode.tram'))
    control.focus()
    await tap(control)

    const refusal = t('refused.message', { what: t('refused.lineShow', { line: '14' }) })
    expect(storage.read().hiddenLines).toEqual([tram14])
    expect(listedLines()).toEqual(['Tram 14'])
    expect(document.activeElement).toBe(control)
    expect(within(linesSection()).getByText(refusal)).toBeDefined()
    expect(heard()).toBe("La ligne 14 n'a pas pu être réaffichée. Le téléphone ne peut pas enregistrer ce changement.")
  })
})
