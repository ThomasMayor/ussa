import { TransportMode } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { type HistoryEntry, historyEntryOf, ScreenKind, StartScreenWay } from '../src/app/use-screen-history.ts'

export const goneStopHistoryEntry: HistoryEntry = {
  screen: {
    kind: ScreenKind.Stop,
    stopId: 'ch:1:sloid:99999',
    stopName: 'Genève, Disparu',
    stopModes: [TransportMode.Bus],
    startWay: StartScreenWay.None,
  },
  depth: 1,
}

export async function pushHistoryEntry(page: Page, entry: HistoryEntry): Promise<void> {
  await page.evaluate((pushed) => {
    window.history.pushState(pushed, '')
  }, entry)
}

export async function shownHistoryEntry(page: Page): Promise<HistoryEntry | undefined> {
  return historyEntryOf(await page.evaluate((): unknown => window.history.state))
}
