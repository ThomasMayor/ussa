import { never } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { afterEach, describe, expect, it } from 'vitest'
import { ageText } from '../../src/board/data-age.tsx'
import { helpChapterContent } from '../../src/help/help-chapter-content.ts'
import { HelpChapter, helpChapters, HelpItemKind, HelpSample } from '../../src/help/help-chapters.ts'
import { helpSampleNow, sampleNearbyBoard, sampleWayOut } from '../../src/help/help-example-data.ts'
import { legendSamples, sampleLineDepartures, sampleSavedPlace } from '../../src/help/help-map-examples.tsx'
import { helpSampleName, helpSampleParts } from '../../src/help/help-sample-texts.ts'
import { HelpSampleView } from '../../src/help/help-samples.tsx'
import { helpPlainText } from '../../src/help/help-text.tsx'
import { t } from '../../src/i18n/t.ts'
import { AppMenuProvider, MenuControl } from '../../src/menu/app-menu.tsx'
import { mapMarkerAttribute } from '../../src/map/marker-kinds.ts'
import { MenuEntry, MenuPick } from '../../src/menu/menu-entry.ts'
import { ArrivalKind } from '../../src/app/use-screen-history.ts'
import { HelpScreen } from '../../src/help/help-screen.tsx'
import { ComponentMark, componentMarkSelector } from '../../src/ui/dom-marks.ts'

const listSamples: readonly HelpSample[] = [HelpSample.Times, HelpSample.Ages, HelpSample.MapLegend]
const viewSamples = Object.values(HelpSample).filter((sample) => !listSamples.includes(sample))

function chapterOfSample(sample: HelpSample): HelpChapter {
  switch (sample) {
    case HelpSample.Start:
      return HelpChapter.Start
    case HelpSample.NearbyHeader:
    case HelpSample.LineActions:
      return HelpChapter.NearbyBoard
    case HelpSample.Row:
    case HelpSample.Times:
      return HelpChapter.ReadingRow
    case HelpSample.LineScreen:
      return HelpChapter.Line
    case HelpSample.MapLegend:
      return HelpChapter.Map
    case HelpSample.PlaceBand:
    case HelpSample.PlaceEntry:
      return HelpChapter.Places
    case HelpSample.Ages:
    case HelpSample.Banner:
      return HelpChapter.Freshness
    case HelpSample.StopGroup:
      return HelpChapter.ByStop
    case HelpSample.StopHeader:
      return HelpChapter.StopBoard
    case HelpSample.SearchResult:
      return HelpChapter.Search
    case HelpSample.FavouritesEditing:
      return HelpChapter.Favourites
    case HelpSample.Menu:
      return HelpChapter.Menu
    case HelpSample.Settings:
      return HelpChapter.Settings
    case HelpSample.States:
      return HelpChapter.StateCards
    case HelpSample.UpdateMessage:
      return HelpChapter.HomeScreen
    default:
      return never(sample)
  }
}

function samplesOf(chapter: HelpChapter): HelpSample[] {
  return helpChapterContent(chapter).items.flatMap((item) => (item.kind === HelpItemKind.Sample ? [item.sample] : []))
}

function renderSample(sample: HelpSample): HTMLElement {
  render(<HelpSampleView sample={sample} />)

  return screen.getByRole('figure', {
    name: t('help.example.name', { caption: helpPlainText(helpSampleName(sample)) }),
  })
}

function exampleView(figure: HTMLElement): HTMLElement {
  const view = figure.querySelector<HTMLElement>('.help-example-view')
  if (view === null) {
    throw new Error('No example view')
  }

  return view
}

afterEach(() => {
  cleanup()
})

describe('the live examples of Aide (owner choice of 2026-11-29, T132)', () => {
  it('places each example once, in its own chapter, and leaves the essentials, the phone aids and À propos as text', () => {
    for (const sample of Object.values(HelpSample)) {
      expect(
        helpChapters.flatMap((chapter) =>
          samplesOf(chapter)
            .filter((shown) => shown === sample)
            .map(() => chapter),
        ),
        sample,
      ).toEqual([chapterOfSample(sample)])
    }

    for (const chapter of [HelpChapter.Essentials, HelpChapter.PhoneAids, HelpChapter.About]) {
      expect(samplesOf(chapter), chapter).toEqual([])
    }
  })

  it('sends the walking entry of the essentials to the times example of « Lire une rangée », which shows the walker', () => {
    const walking = helpChapterContent(HelpChapter.Essentials).items.find(
      (item) => item.kind === HelpItemKind.Text && item.text.key === 'help.essentials.walking.text',
    )

    expect(walking?.kind === HelpItemKind.Text ? helpPlainText(walking.text) : '').toContain(
      `«\u00A0${t('help.row.title')}\u00A0»`,
    )
    expect(samplesOf(HelpChapter.ReadingRow)).toContain(HelpSample.Times)
    render(<HelpSampleView sample={HelpSample.Times} />)
    expect(document.querySelector('.help-samples .walk-gate')).not.toBeNull()
  })

  it.each(viewSamples)(
    'shows %s as a figure named « Exemple : … » whose app part is inert and hidden, and whose parts are captioned',
    (sample) => {
      const figure = renderSample(sample)
      const view = exampleView(figure)

      expect(view.hasAttribute('inert')).toBe(true)
      expect(view.getAttribute('aria-hidden')).toBe('true')
      expect(view.childElementCount).toBeGreaterThan(0)
      expect([...figure.querySelectorAll('.help-example-part')].map((part) => part.textContent)).toEqual(
        helpSampleParts(sample).map(helpPlainText),
      )
      expect(helpSampleParts(sample).length).toBeGreaterThan(0)
    },
  )

  it('builds its rows from a board at the fixed instant, with a reachable first departure', () => {
    expect(sampleWayOut?.lineCode).toBe('14')
    expect(sampleWayOut?.nextDepartures.length).toBe(3)
    expect(Date.parse(sampleNearbyBoard.generatedAt)).toBeLessThan(helpSampleNow)
  })

  it('shows a whole row at the fixed instant, and the same row with its line actions open', () => {
    const row = exampleView(renderSample(HelpSample.Row))
    expect(row.textContent).toContain('P+R Bernex')
    expect(row.querySelector('.departure-token-next .departure-token-time')?.textContent).toBe('4′')
    expect([...row.querySelectorAll('.departure-token-time')].map((time) => time.textContent)).toEqual([
      '4′',
      '12′',
      '20′',
    ])
    expect(row.querySelector('.line-actions')).toBeNull()
    cleanup()

    const actions = exampleView(renderSample(HelpSample.LineActions))
    expect(actions.querySelector('.line-actions')?.textContent).toContain(t('board.line.hide', { line: '14' }))
  })

  it('shows both headers with data just answered, « en direct », at the fixed instant', () => {
    expect(exampleView(renderSample(HelpSample.NearbyHeader)).querySelector('.data-age')?.textContent).toBe(
      t('board.live'),
    )
    cleanup()

    expect(exampleView(renderSample(HelpSample.StopHeader)).querySelector('.stop-status')?.textContent).toContain(
      t('board.live'),
    )
  })

  it('never writes the sample favourites, whatever a star would ask', async () => {
    const view = exampleView(renderSample(HelpSample.SearchResult))
    const star = view.querySelector<HTMLButtonElement>('.favourite-toggle')
    star?.click()
    await Promise.resolve()

    expect(view.querySelector('.favourite-toggle')?.getAttribute('aria-pressed')).toBe('true')
  })

  it('marks the sample stop as a favourite in the stop group, the stop header and the search result', () => {
    for (const sample of [HelpSample.StopGroup, HelpSample.StopHeader, HelpSample.SearchResult]) {
      const view = exampleView(renderSample(sample))

      expect(view.querySelector('.favourite-toggle')?.getAttribute('aria-pressed'), sample).toBe('true')
      cleanup()
    }
  })

  it('shows Favoris in edit mode with a spacer on each end and the undo row', () => {
    const view = exampleView(renderSample(HelpSample.FavouritesEditing))

    expect(view.querySelectorAll('.favourite-edit-spacer')).toHaveLength(2)
    expect(view.querySelector('.favourite-undo')?.textContent).toContain(t('favourites.undo.action'))
  })

  it('shows the menu with Paramètres as the current entry', () => {
    const view = exampleView(renderSample(HelpSample.Menu))

    expect(view.querySelector('[aria-current="page"]')?.textContent).toBe(t('settings.title'))
  })

  it('keeps the menu control of an example closed while the real menu is open', () => {
    render(
      <AppMenuProvider
        open
        current={undefined}
        onOpen={() => undefined}
        onClose={() => undefined}
        pickOf={() => MenuPick.OpensScreen}
        onOpenEntry={() => undefined}
        onCloseToCard={() => undefined}
      >
        <MenuControl />
        <HelpSampleView sample={HelpSample.NearbyHeader} />
      </AppMenuProvider>,
    )
    const [real, example] = [...document.querySelectorAll('.menu-control')]

    expect(real?.classList.contains('menu-control-open')).toBe(true)
    expect(example?.closest('.help-example-view')).not.toBeNull()
    expect(example?.classList.contains('menu-control-open')).toBe(false)
  })

  it('puts the focus back on the real Aide heading, not on a heading inside an example, when the menu closes onto it', () => {
    function Harness() {
      const [open, setOpen] = useState(false)

      return (
        <AppMenuProvider
          open={open}
          current={MenuEntry.Help}
          onOpen={() => {
            setOpen(true)
          }}
          onClose={() => {
            setOpen(false)
          }}
          pickOf={() => MenuPick.ClosesOnHeading}
          onOpenEntry={() => undefined}
          onCloseToCard={() => undefined}
        >
          <HelpScreen onBack={() => undefined} arrival={ArrivalKind.Opened} returnTo={undefined} />
        </AppMenuProvider>
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: t('help.stop.title') }))
    expect(document.querySelectorAll('.help-example-view h1').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByRole('button', { name: t('menu.open') })[0] ?? document.body)
    fireEvent.click(screen.getByRole('button', { name: t('help.title') }))

    expect(document.activeElement?.textContent).toBe(t('help.title'))
    expect(document.activeElement?.closest('.help-example-view')).toBeNull()
  })

  it('shows the failure banner and two state cards with their actions', () => {
    expect(exampleView(renderSample(HelpSample.Banner)).textContent).toContain(
      t('board.banner.offline', { age: ageText(3 * 60_000) }),
    )
    cleanup()

    const states = exampleView(renderSample(HelpSample.States))
    expect(states.querySelectorAll('.state-card')).toHaveLength(2)
    expect(states.textContent).toContain(t('state.offline.title'))
    expect(states.textContent).toContain(t('state.action.retry'))
  })
})

describe('the examples of the map, the places and the line screen (003 T078, research R19, evaluation rule 47)', () => {
  it('shows the line screen of the sample row: its header, then one row per departure, the stop first', () => {
    const view = exampleView(renderSample(HelpSample.LineScreen))

    expect(view.querySelector('h1')?.textContent).toBe(
      `${t('line.title', { destination: 'P+R Bernex' })}${t('line.titleSpoken', { destination: 'P+R Bernex' })}`,
    )
    expect(view.querySelector('.stop-status')?.textContent).toBe(
      t('line.sub', { mode: t('mode.tram'), line: '14', status: t('board.live') }),
    )
    expect(sampleLineDepartures?.departures).toHaveLength(3)
    expect([...view.querySelectorAll('.line-row .line-row-stop')].map((stop) => stop.textContent)).toEqual([
      'Bel-Air',
      'Bel-Air',
      'Bel-Air',
    ])
    expect([...view.querySelectorAll('.line-row .departure-token-time')].map((time) => time.textContent)).toEqual([
      '4′',
      '12′',
      '20′',
    ])
    expect(view.querySelectorAll('.line-row .departure-token-next')).toHaveLength(1)
    expect(view.querySelector('.line-row .way-out-distance')?.textContent).toBe(
      t('board.walkingDistance', { meters: '150' }),
    )
    expect(view.querySelector('.line-row-destination')).toBeNull()
  })

  it('shows the band of a place named after the nearest stop, with its save control and « Ma position »', () => {
    const view = exampleView(renderSample(HelpSample.PlaceBand))

    expect(view.querySelector('.place-band-name')?.textContent).toBe(
      `${t('place.label')}${t('place.defaultName', { stop: 'Bel-Air' })}`,
    )
    expect(view.querySelector('.place-band-around')?.textContent).toBe(`${t('place.around')} ${t('place.notYou')}`)
    expect(view.querySelector('.place-band-save')?.getAttribute('aria-label')).toBe(t('place.save'))
    expect(view.querySelector('.place-band-back')?.textContent).toBe(t('place.backToPosition'))
  })

  it('shows a saved place of the favourites in edit mode: the pin, its name, « Renommer », and no form', () => {
    const view = exampleView(renderSample(HelpSample.PlaceEntry))
    const quoted = t('place.quoted', { name: sampleSavedPlace.name })

    expect(sampleSavedPlace.name).toBe(t('help.sample.place.home'))
    expect(view.querySelector('.favourite-place-open svg')).not.toBeNull()
    expect(view.querySelector('.favourite-place-open .search-result-name')?.textContent).toBe(
      `${t('place.label')}${sampleSavedPlace.name}`,
    )
    expect(view.querySelector('[data-rename-of]')?.getAttribute('aria-label')).toBe(
      t('favourites.rename', { name: quoted }),
    )
    expect(view.querySelectorAll('.favourite-edit-spacer')).toHaveLength(2)
    expect(view.querySelector('form')).toBeNull()
  })

  it("shows the legend of the map from the markers' own shapes, each hidden from screen readers and captioned", () => {
    render(<HelpSampleView sample={HelpSample.MapLegend} />)
    const legend = screen.getByRole('figure', {
      name: t('help.example.name', { caption: t('help.sample.legend.name') }),
    })
    const items = [...legend.querySelectorAll('li.help-sample')]

    expect(
      items.map((item) =>
        item.querySelector(`.help-sample-marker [${mapMarkerAttribute}]`)?.getAttribute(mapMarkerAttribute),
      ),
    ).toEqual(['platform', 'stop', 'stacked-stop', 'rider', 'rider', 'rider', 'place', 'candidate'])
    expect(items.map((item) => item.querySelector('.help-sample-caption')?.textContent)).toEqual(
      legendSamples.map(({ caption }) => helpPlainText(caption)),
    )
    expect(legendSamples.map(({ caption }) => caption.key)).toEqual([
      'help.sample.legend.platform',
      'help.sample.legend.stop',
      'help.sample.legend.stacked',
      'help.sample.legend.rider',
      'help.sample.legend.heading',
      'help.sample.legend.accuracy',
      'help.sample.legend.place',
      'help.sample.legend.candidate',
    ])
    for (const item of items) {
      expect(item.querySelector('.help-sample-marker')?.getAttribute('aria-hidden')).toBe('true')
      expect(item.querySelector('.visually-hidden')?.textContent).toBe(t('help.example.item'))
    }
  })

  it('draws the platform square at the size of the map, the heading on one dot only and the accuracy circle on another', () => {
    render(<HelpSampleView sample={HelpSample.MapLegend} />)
    const markers = [...document.querySelectorAll('.help-sample-marker')]

    expect(markers[0]?.textContent).toBe('A')
    expect(markers[0]?.querySelector<HTMLElement>('.map-square')?.style.width).toBe('22px')
    expect(markers[2]?.querySelector('.map-square-stacked')).not.toBeNull()
    expect(markers.map((marker) => marker.querySelector('.map-rider-heading') !== null)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
    ])
    expect(markers[4]?.querySelector<SVGElement>('.map-rider-heading')?.style.transform).toBe('rotate(40deg)')
    expect(markers.map((marker) => marker.querySelector('.map-rider-accuracy') !== null)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      false,
    ])
    expect(markers[5]?.querySelector<HTMLElement>('.map-rider-accuracy')?.style.width).toBe('44.8px')
  })
})

describe('the update band in Aide (004 T075, design evaluation rule 15)', () => {
  it("shows the band's own sentence, still and inert, without the mark of the real band", () => {
    render(<HelpSampleView sample={HelpSample.UpdateMessage} />)
    const shown = document.querySelector('.help-example-view .update-message')

    expect(shown?.textContent).toBe(t('update.message'))
    expect(shown?.closest('[inert]')).not.toBeNull()
    expect(document.querySelector(componentMarkSelector(ComponentMark.UpdateMessage))).toBeNull()
  })
})
