import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { helpChapterContent } from '../../src/help/help-chapter-content.ts'
import { HelpChapter, helpChapters, HelpItemKind, HelpSample } from '../../src/help/help-chapters.ts'
import { FineClock } from '../../src/board/fine-clock.tsx'
import { HelpSampleView } from '../../src/help/help-samples.tsx'
import { HelpScreen } from '../../src/help/help-screen.tsx'
import { helpPlainText } from '../../src/help/help-text.tsx'
import { t } from '../../src/i18n/t.ts'
import { renderAnnounced } from '../support/announced.tsx'

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-11-29T18:00:00+01:00') })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function spokenOf(sample: HTMLElement): string[] {
  return [...sample.querySelectorAll('.visually-hidden')].map((element) => element.textContent.trim())
}

describe('the samples of Aide (002 T113, FR-019, constitution II)', () => {
  it('marks the times of a row as an example, visibly and for screen readers', () => {
    render(<HelpSampleView sample={HelpSample.Times} />)
    const example = screen.getByRole('figure', { name: "Exemple : les heures d'une rangée" })

    expect(within(example).getByText(t('help.example')).getAttribute('aria-hidden')).toBe('true')
    expect(within(example).getAllByRole('listitem')).toHaveLength(7)
  })

  it("says each sample time as the board says it, from the board's own components", () => {
    render(<HelpSampleView sample={HelpSample.Times} />)
    const samples = screen.getAllByRole('listitem')

    const example = t('help.example.item')
    expect(samples.map(spokenOf)).toEqual([
      [example, "départ dans 4 minutes, temps réel, 2 minutes d'avance, prochain départ"],
      [example, 'départ maintenant, temps réel'],
      [example, 'départ dans 11 minutes, temps réel, 3 minutes de retard'],
      [example, 'départ dans 19 minutes, horaire prévu'],
      [example, 'départ dans 1 minute, temps réel, trop tard', 'départ dans 9 minutes, temps réel, prochain départ'],
      [example, 'départ dans 9 minutes, horaire prévu, supprimé'],
      [example, 'parti il y a 2\u00A0min'],
    ])
    expect(samples[4]?.querySelector('.walk-gate')).not.toBeNull()
  })

  it('shows the three faces of the data age, as an example, without a refresh button', () => {
    render(<HelpSampleView sample={HelpSample.Ages} />)
    const example = screen.getByRole('figure', { name: 'Exemple : la fraîcheur des données' })

    expect(
      [...example.querySelectorAll('.help-sample-age')].map((element) => element.textContent.replace(/[ \n]+/g, ' ')),
    ).toEqual([t('board.live'), t('board.upToDate'), 'données anciennes il y a 3 min'])
    expect(within(example).queryByRole('button')).toBeNull()
    expect(example.querySelector('.data-age-old')).not.toBeNull()
  })

  it('keeps its fixed instant inside a board clock too, so no sample turns departed (Review I S1)', async () => {
    render(
      <FineClock>
        <HelpSampleView sample={HelpSample.Times} />
      </FineClock>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })

    expect(spokenOf(screen.getAllByRole('listitem')[0] ?? document.body)).toContain(
      "départ dans 4 minutes, temps réel, 2 minutes d'avance, prochain départ",
    )
  })

  it('never ticks: the samples keep their times while the clock runs', async () => {
    render(<HelpSampleView sample={HelpSample.Times} />)
    const before = screen.getAllByRole('listitem').map((sample) => sample.textContent)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000)
    })

    expect(screen.getAllByRole('listitem').map((sample) => sample.textContent)).toEqual(before)
  })
})

describe('HelpScreen (002 T114, AS-5.3, design decision 13)', () => {
  function renderHelp(arrival = ArrivalKind.Opened) {
    const onBack = vi.fn<() => void>()
    renderAnnounced(<HelpScreen onBack={onBack} arrival={arrival} returnTo={undefined} />)

    return onBack
  }

  function chapterToggle(chapter: HelpChapter): HTMLElement {
    return screen.getByRole('button', { name: helpPlainText(helpChapterContent(chapter).title) })
  }

  it('opens on its heading, with the intro and every chapter closed', () => {
    renderHelp()

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('help.title') }))
    expect(document.querySelector('.help-intro')?.textContent).toBe(t('help.intro'))
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(
      helpChapters.map((chapter) => helpPlainText(helpChapterContent(chapter).title)),
    )
    for (const chapter of helpChapters) {
      expect(chapterToggle(chapter).getAttribute('aria-expanded'), chapter).toBe('false')
    }
  })

  it('returns from a screen opened by its menu with the focus on the menu control', () => {
    renderAnnounced(
      <HelpScreen onBack={() => undefined} arrival={ArrivalKind.Returned} returnTo={{ kind: ReturnTargetKind.Menu }} />,
    )

    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('menu.open') }))
  })

  it('opens one chapter at a time, the focus staying on its control', () => {
    renderHelp()
    const rowChapter = chapterToggle(HelpChapter.ReadingRow)
    rowChapter.focus()
    fireEvent.click(rowChapter)

    expect(rowChapter.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(rowChapter)
    expect(screen.getByRole('figure', { name: "Exemple : les heures d'une rangée" })).toBeDefined()

    fireEvent.click(chapterToggle(HelpChapter.Freshness))

    expect(rowChapter.getAttribute('aria-expanded')).toBe('false')
    expect(chapterToggle(HelpChapter.Freshness).getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByRole('figure', { name: "Exemple : les heures d'une rangée" })).toBeNull()

    fireEvent.click(chapterToggle(HelpChapter.Freshness))

    expect(chapterToggle(HelpChapter.Freshness).getAttribute('aria-expanded')).toBe('false')
  })

  it('shows a chapter with its lead and every item, the state cards one per card', () => {
    renderHelp()
    fireEvent.click(chapterToggle(HelpChapter.StateCards))
    const content = helpChapterContent(HelpChapter.StateCards)

    expect(document.querySelector('.help-lead')?.textContent).toBe(helpPlainText(content.lead))
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(
      content.items.filter((item) => item.kind === HelpItemKind.Text).length,
    )
    expect(screen.getByRole('heading', { level: 3, name: t('state.offline.title') })).toBeDefined()
    expect(screen.getByRole('heading', { level: 3, name: 'Aucun arrêt à moins de 300 m' })).toBeDefined()
  })

  it('goes back through its back control', () => {
    const onBack = renderHelp()
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))

    expect(onBack).toHaveBeenCalledOnce()
  })
})
