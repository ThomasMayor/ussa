import {
  boardRefreshIntervalMilliseconds,
  clockThresholdMinutes,
  defaultPlaceNameRadiusMeters,
  departedWindowMilliseconds,
  maximumPlaceNameLength,
  minimumSearchQueryLength,
  never,
  nextDeparturesPerWayOut,
  SearchRadius,
  staleAfterMilliseconds,
  unsavedPlaceBackgroundLimitMilliseconds,
  walkingSpeedMetersPerHour,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { ScreenKind } from '../../src/app/use-screen-history.ts'
import { HelpCard, helpCards, helpCardTitleKey } from '../../src/help/help-cards.ts'
import { helpChapterContent } from '../../src/help/help-chapter-content.ts'
import {
  HelpChapter,
  helpChapterOfScreen,
  helpChapters,
  HelpItemKind,
  HelpSample,
} from '../../src/help/help-chapters.ts'
import { legendSamples } from '../../src/help/help-map-examples.tsx'
import { helpSampleName, helpSampleParts } from '../../src/help/help-sample-texts.ts'
import { agesSamples, timesSamples } from '../../src/help/help-samples.tsx'
import { type HelpText, helpText, HelpValueKind, helpPlainText } from '../../src/help/help-text.tsx'
import { fr } from '../../src/i18n/fr.ts'
import { helpFr } from '../../src/i18n/help.fr.ts'
import { t } from '../../src/i18n/t.ts'
import { MenuEntry, menuEntries, menuEntriesOf } from '../../src/menu/menu-entry.ts'
import { poorAccuracyMeters } from '../../src/position/position-source.ts'

const screenKeys = ['help.title', 'help.intro', 'help.example', 'help.example.name', 'help.example.item']
const sampleDataKeys = ['help.sample.place.home']

function chapterTexts(chapter: HelpChapter): HelpText[] {
  const content = helpChapterContent(chapter)

  return [
    content.title,
    content.lead,
    ...content.items.flatMap((item) => {
      switch (item.kind) {
        case HelpItemKind.Text:
          return item.term === undefined ? [item.text] : [item.term, item.text]
        case HelpItemKind.Sample:
          return []
        default:
          return never(item)
      }
    }),
  ]
}

function sampleTexts(): HelpText[] {
  return [
    ...Object.values(HelpSample).flatMap((sample) => [helpSampleName(sample), ...helpSampleParts(sample)]),
    ...timesSamples.map(({ caption }) => caption),
    ...agesSamples.map(({ caption }) => caption),
    ...legendSamples.map(({ caption }) => caption),
  ]
}

function allTexts(): HelpText[] {
  return [...helpChapters.flatMap(chapterTexts), ...sampleTexts()]
}

function figureEntry(name: string, value: number): [string, number] {
  return [name, value]
}

function cardTitleKeys(): string[] {
  return [
    ...Object.keys(fr).filter((key) => /^state\.\w+\.title$/.test(key)),
    'search.noResult.title',
    'search.failed.title',
    'favourites.empty.title',
  ]
}

describe('Aide covers every screen and every state card (002 T113, AS-5.3)', () => {
  it('maps every screen kind but Aide itself to its own chapter', () => {
    expect(Object.fromEntries(Object.values(ScreenKind).map((kind) => [kind, helpChapterOfScreen(kind)]))).toEqual({
      [ScreenKind.Board]: HelpChapter.NearbyBoard,
      [ScreenKind.Search]: HelpChapter.Search,
      [ScreenKind.Stop]: HelpChapter.StopBoard,
      [ScreenKind.Settings]: HelpChapter.Settings,
      [ScreenKind.Start]: HelpChapter.Start,
      [ScreenKind.Favourites]: HelpChapter.Favourites,
      [ScreenKind.Help]: undefined,
      [ScreenKind.About]: HelpChapter.About,
      [ScreenKind.Line]: HelpChapter.Line,
      [ScreenKind.ReplaceActivation]: HelpChapter.Settings,
    })
  })

  it('lists the 14 chapters of 002 (research R16), the three of 003 (research R19) and the one of 004 once each', () => {
    expect(helpChapters).toHaveLength(18)
    expect(new Set(helpChapters).size).toBe(18)
    expect([...helpChapters].sort()).toEqual(Object.values(HelpChapter).sort())
  })

  it('puts the line screen after the row that opens it, and the map and the places after the two views of the board', () => {
    expect(helpChapters.slice(2, 10)).toEqual([
      HelpChapter.NearbyBoard,
      HelpChapter.ReadingRow,
      HelpChapter.Line,
      HelpChapter.Freshness,
      HelpChapter.ByStop,
      HelpChapter.Map,
      HelpChapter.Places,
      HelpChapter.StopBoard,
    ])
  })

  it('has one card per state card title of the app, each named by that title', () => {
    expect([...helpCards].sort()).toEqual(Object.values(HelpCard).sort())
    expect(helpCards.map(helpCardTitleKey).sort()).toEqual(cardTitleKeys().sort())
  })

  it('holds one item per card in the state cards chapter, its term being the card title', () => {
    const [example, ...items] = helpChapterContent(HelpChapter.StateCards).items

    expect(example).toEqual({ kind: HelpItemKind.Sample, sample: HelpSample.States })
    expect(items).toHaveLength(helpCards.length)
    items.forEach((item, index) => {
      expect(item.kind).toBe(HelpItemKind.Text)
      if (item.kind === HelpItemKind.Text) {
        expect(item.term?.key).toBe(helpCardTitleKey(helpCards[index] ?? HelpCard.NotActivated))
      }
    })
  })

  it('gives each chapter a title and a lead', () => {
    for (const chapter of helpChapters) {
      const { title, lead } = helpChapterContent(chapter)

      expect(helpPlainText(title), chapter).not.toBe('')
      expect(helpPlainText(lead), chapter).not.toBe('')
      expect(title.key, chapter).toMatch(/^help\.\w+\.title$/)
      expect(lead.key, chapter).toMatch(/^help\.\w+\.lead$/)
    }
  })
})

describe('the help texts (002 T113, FR-019)', () => {
  it('uses every help key exactly once', () => {
    const used = [...screenKeys, ...sampleDataKeys, ...allTexts().map(({ key }) => key)].filter((key) =>
      key.startsWith('help.'),
    )

    expect([...used].sort()).toEqual(Object.keys(helpFr).sort())
  })

  it('fills every placeholder of every text', () => {
    for (const text of allTexts()) {
      expect(helpPlainText(text), text.key).not.toMatch(/[{}]/)
    }
  })

  it('quotes only labels of the app itself, never another help text', () => {
    const labels = allTexts().flatMap(({ values }) =>
      Object.values(values).flatMap((value) => (value.kind === HelpValueKind.Label ? [value.key] : [])),
    )

    expect(labels.length).toBeGreaterThan(20)
    for (const key of labels) {
      expect(Object.keys(fr), key).toContain(key)
      expect(key === 'help.title' || !key.startsWith('help.'), key).toBe(true)
    }
  })

  it('quotes the figures of the core constants and of the position rule', () => {
    const figures = new Map(
      allTexts().flatMap(({ key, values }) =>
        Object.entries(values).flatMap(([name, value]) =>
          value.kind === HelpValueKind.Figure ? [figureEntry(`${key}|${name}`, value.value)] : [],
        ),
      ),
    )
    const expected: Record<string, number> = {
      'help.essentials.radius.text|nearby': SearchRadius.Nearby,
      'help.essentials.radius.text|wider': SearchRadius.Wider,
      'help.essentials.radius.text|widest': SearchRadius.Widest,
      'help.essentials.refresh.text|seconds': boardRefreshIntervalMilliseconds / 1000,
      'help.essentials.refresh.text|minutes': staleAfterMilliseconds / 60_000,
      'help.essentials.walking.text|speed': walkingSpeedMetersPerHour / 1000,
      'help.nearby.notice.text|accuracy': poorAccuracyMeters,
      'help.row.lead|count': nextDeparturesPerWayOut,
      'help.row.now.text|clock': clockThresholdMinutes,
      'help.row.departed.text|minutes': departedWindowMilliseconds / 60_000,
      'help.places.unsaved.text|minutes': unsavedPlaceBackgroundLimitMilliseconds / 60_000,
      'help.places.save.text|radius': defaultPlaceNameRadiusMeters,
      'help.places.rename.text|max': maximumPlaceNameLength,
      'help.places.position.text|accuracy': poorAccuracyMeters,
      'help.freshness.lead|seconds': boardRefreshIntervalMilliseconds / 1000,
      'help.freshness.live.text|minutes': staleAfterMilliseconds / 60_000,
      'help.freshness.upToDate.text|minutes': staleAfterMilliseconds / 60_000,
      'help.freshness.stale.text|minutes': staleAfterMilliseconds / 60_000,
      'help.search.field.text|letters': minimumSearchQueryLength,
      'state.noStopNearby.title|radius': SearchRadius.Nearby,
      'help.states.noStopNearby|wider': SearchRadius.Wider,
      'help.states.noStopNearby|widest': SearchRadius.Widest,
      'help.sample.ages.live|minutes': staleAfterMilliseconds / 60_000,
      'help.sample.ages.upToDate|minutes': staleAfterMilliseconds / 60_000,
      'help.sample.ages.stale|minutes': staleAfterMilliseconds / 60_000,
      'help.sample.menu.entries|count': menuEntries.length,
    }

    expect(Object.fromEntries(figures)).toEqual(expected)
  })

  it('names the app and reads the figures as the board does: 300 m, 60 s, 2 min, 5 km/h', () => {
    expect(helpPlainText(helpChapterContent(HelpChapter.Essentials).lead)).toContain(t('app.name'))
    const essentials = chapterTexts(HelpChapter.Essentials).map(helpPlainText).join(' ')

    expect(essentials).toContain('300 m')
    expect(essentials).toContain('60 s')
    expect(essentials).toContain('2 min')
    expect(essentials).toContain('5 km/h')
  })
})

function labelsOf(chapter: HelpChapter): string[] {
  return chapterTexts(chapter).flatMap(({ values }) =>
    Object.values(values).flatMap((value) => (value.kind === HelpValueKind.Label ? [value.key] : [])),
  )
}

function termsOf(chapter: HelpChapter): string[] {
  return helpChapterContent(chapter).items.flatMap((item) =>
    item.kind === HelpItemKind.Text && item.term !== undefined ? [helpPlainText(item.term)] : [],
  )
}

function plainTextOf(chapter: HelpChapter): string {
  return chapterTexts(chapter).map(helpPlainText).join(' ')
}

describe('Aide explains the map, the places and the line screen (003 T078, FR-023, research R19)', () => {
  it('names the line screen by the labels of the app: both views, the end note and the back control', () => {
    expect(labelsOf(HelpChapter.Line).sort()).toEqual(
      ['board.back', 'board.view.byLine', 'board.view.byStop', 'line.end'].sort(),
    )
    expect(termsOf(HelpChapter.Line)).toContain(t('line.end'))
  })

  it('names the map by the labels of the app: the zoom hint, the incomplete chip, the credit and Paramètres', () => {
    expect(labelsOf(HelpChapter.Map).sort()).toEqual(
      ['map.attribution', 'map.incomplete', 'map.zoomHint', 'settings.title'].sort(),
    )
  })

  it('names the places by the labels of the app: the pill, the card action, the save control, the default name, the rename control, the shortcut and its menu entry', () => {
    expect(new Set(labelsOf(HelpChapter.Places))).toEqual(
      new Set([
        'map.here',
        'state.action.chooseOnMap',
        'departure.tooLate',
        'place.save',
        'place.genericName',
        'favourites.rename.label',
        'favourites.edit',
        'position.save',
        'menu.savePosition',
      ]),
    )
  })

  it('reads the figures of the places as the app applies them: 30 min, 1 000 m, 40 characters, 100 m', () => {
    const places = plainTextOf(HelpChapter.Places)

    expect(places).toContain('plus de 30\u00A0min')
    expect(places).toContain('à moins de 1\u202F000\u00A0m')
    expect(places).toContain('40 caractères au plus')
    expect(places).toContain('de plus de 100\u00A0m')
  })

  it('says the map is not offered to screen readers nor to the keyboard (FR-021)', () => {
    expect(helpFr['help.map.reader.term']).toBe("Lecteur d'écran et clavier")
    expect(helpFr['help.map.reader.text']).toContain('La carte ne leur est pas proposée, ni ses boutons.')
  })

  it('explains the pressed state of a row where a rider learns to read it, and sends to the line chapter (decision B7)', () => {
    const items = helpChapterContent(HelpChapter.ReadingRow).items
    const last = items.at(-1)

    expect(last?.kind === HelpItemKind.Text ? last.text.key : undefined).toBe('help.row.open.text')
    expect(helpFr['help.row.open.text']).toContain('elle réagit sous le doigt')
    expect(helpFr['help.row.open.text']).toContain(`«\u00A0${helpFr['help.line.title']}\u00A0»`)
  })

  it("calls a state card « carte d'état » everywhere, so that « la carte » alone is the map (evaluation, left to G12)", () => {
    const aboutTheMap = /^help\.(map|places)\.|^help\.sample\.legend\./
    const saysCardAlone = Object.entries(helpFr)
      .filter(([key, text]) => !aboutTheMap.test(key) && /cartes?\b(?! d'état)/i.test(text))
      .map(([key]) => key)

    expect(saysCardAlone).toEqual(['help.states.locationDenied', 'help.homeScreen.offline.text'])
    expect(helpFr['help.states.locationDenied']).toContain("autour d'un point de la carte")
    expect(helpFr['help.homeScreen.offline.text']).toContain('La carte a besoin du réseau.')
    expect(helpFr['help.states.title']).toBe("Les cartes d'état")
  })

  it('tells of « Choisir un lieu sur la carte » on the two cards without a position (decision B10)', () => {
    for (const card of [HelpCard.LocationDenied, HelpCard.NoFix]) {
      const items = helpChapterContent(HelpChapter.StateCards).items
      const item = items.find((each) => each.kind === HelpItemKind.Text && each.term?.key === helpCardTitleKey(card))

      expect(item?.kind === HelpItemKind.Text ? helpPlainText(item.text) : '', card).toContain(
        `«\u00A0${t('state.action.chooseOnMap')}\u00A0»`,
      )
    }
  })

  it('tells of one more menu entry on the nearby board, named by its label and placed after Favoris', () => {
    const [, sixth] = helpChapterContent(HelpChapter.Menu).items

    expect(menuEntriesOf(true)).toHaveLength(6)
    expect(menuEntriesOf(true)).toContain(MenuEntry.SavePosition)
    expect(sixth?.kind === HelpItemKind.Text ? helpPlainText(sixth.term ?? sixth.text) : '').toBe(
      t('menu.savePosition'),
    )
    expect(helpPlainText(sixth?.kind === HelpItemKind.Text ? sixth.text : helpText('help.title'))).toContain(
      `Une entrée de plus, après ${t('favourites.title')},`,
    )
    expect(menuEntriesOf(true).indexOf(MenuEntry.SavePosition)).toBe(
      menuEntriesOf(true).indexOf(MenuEntry.Favourites) + 1,
    )
  })

  it("counts a saved place among the favourites: the opening, Page d'accueil, the list and the reopen rule", () => {
    expect(helpFr['help.essentials.opening.text']).toContain("le tableau d'un favori, arrêt ou lieu enregistré")
    expect(helpFr['help.start.favourites.text']).toContain("les départs autour d'un lieu enregistré")
    expect(helpFr['help.favourites.lead']).toContain('Un favori est un arrêt, ou un lieu enregistré,')
    expect(helpFr['help.favourites.reopen.text']).toContain("celui d'un favori, arrêt ou lieu,")
  })

  it('keeps the privacy sentence as the owner chose it on 2026-12-02: only the saved places are added', () => {
    expect(helpFr['help.phone.privacy.text']).toBe(
      "Votre position sert seulement à trouver les arrêts proches, le temps de la demande\u00A0; elle n'est ni gardée ni partagée. Vos favoris, lieux enregistrés et réglages restent sur ce téléphone.",
    )
  })

  it('says where the distance of a line row shows, and when the end note does', () => {
    expect(helpFr['help.line.row.text']).toContain('sa distance à pied quand le tableau est autour de vous')
    expect(helpFr['help.line.end.text']).toContain('et que les données sont à jour')
    expect(helpFr['help.line.end.text']).toContain('Sans cette mention')
  })

  it('counts a place in use for the search order and for the settings', () => {
    expect(helpFr['help.search.order.text']).toContain('les plus proches de vous, ou du lieu affiché, en premier')
    expect(helpFr['help.settings.lead']).toContain("pour le tableau autour de vous ou autour d'un lieu")
  })

  it('says why the map may not show: unavailable, no drawing, outside its area, no room, and its stops missing', () => {
    const text = helpPlainText(
      helpText('help.map.failures.text', { incomplete: { kind: HelpValueKind.Label, key: 'map.incomplete' } }),
    )

    expect(text).toContain(t('map.incomplete'))
    expect(text).toContain('la place manque')
    expect(text).toContain("Quand ses arrêts n'ont pas pu être chargés")
  })
})

describe('Aide explains the app on the home screen (004 T074, FR-031)', () => {
  const content = helpChapterContent(HelpChapter.HomeScreen)
  const texts = content.items.flatMap((entry) => (entry.kind === HelpItemKind.Text ? [helpPlainText(entry.text)] : []))

  it('comes after the state cards, before the phone, privacy and offline chapter', () => {
    expect(helpChapters.slice(-4)).toEqual([
      HelpChapter.StateCards,
      HelpChapter.HomeScreen,
      HelpChapter.PhoneAids,
      HelpChapter.About,
    ])
  })

  it('belongs to no screen of the app', () => {
    expect(Object.values(ScreenKind).map(helpChapterOfScreen)).not.toContain(HelpChapter.HomeScreen)
  })

  it("gives each browser's menu path to put the app on the home screen", () => {
    expect(texts.some((text) => text.includes("«\u00A0Ajouter l'application à l'écran d'accueil\u00A0»"))).toBe(true)
    expect(texts.some((text) => text.includes('«\u00A0Installer\u00A0»'))).toBe(true)
  })

  it("gives Safari's path on an iPhone in Apple's words (006 FR-014, research R9)", () => {
    const path = helpFr['help.homeScreen.safari.text']
    const steps = ['⋯', 'Partager', "Sur l'écran d'accueil", 'Modifier les actions', 'Ouvrir comme app web', 'Ajouter']

    expect(steps.map((step) => path.indexOf(step))).toEqual(
      steps.map((step) => path.indexOf(step)).toSorted((a, b) => a - b),
    )
    expect(steps.every((step) => path.includes(step))).toBe(true)
  })

  it('says what an iPhone does differently, and the way around (006 FR-016, limits L1 to L5, L9 and L10)', () => {
    const said = texts.join('\n')

    expect(helpFr['help.homeScreen.same.term']).toContain('Android')
    expect(said).toContain('gardent leurs données à part')
    expect(said).toContain("s'ouvre toujours dans Safari")
    expect(said).toContain(`«\u00A0${t('activation.scan')}\u00A0»`)
    expect(said).toContain("sept jours d'utilisation de Safari")
    expect(said).toContain('La caméra ne sert que quand vous scannez un code QR.')
    expect(said).toContain('touchez la flèche ou la maison')
    expect(said).toContain('«\u00A0Position exacte\u00A0»')
    expect(said).toContain('tous les onglets privés fermés')
  })

  it("warns, on the card « Activation requise », that no link opens the app of an iPhone's home screen (limit L2)", () => {
    expect(helpFr['help.states.notActivated']).toContain("un lien n'ouvre jamais l'app de l'écran d'accueil")
    expect(helpFr['help.states.notActivated']).toContain(`«\u00A0${helpFr['help.homeScreen.title']}\u00A0»`)
  })

  it('says in the chapter of the map that an iPhone gives no heading (006 FR-016a, limit L6)', () => {
    const items = helpChapterContent(HelpChapter.Map).items

    expect(items.some((entry) => entry.kind === HelpItemKind.Text && entry.text.key === 'help.map.heading.text')).toBe(
      true,
    )
    expect(helpFr['help.map.heading.text']).toContain("Sur iPhone, votre position n'a pas de pointe")
  })

  it('says in the chapter of the map that it follows the rider, what stops it and what brings it back (006 T072, FR-027)', () => {
    const items = helpChapterContent(HelpChapter.Map).items
    const said = helpFr['help.map.follow.text']

    expect(items.some((entry) => entry.kind === HelpItemKind.Text && entry.text.key === 'help.map.follow.text')).toBe(
      true,
    )
    expect(said).toContain('avec un rond plein, la carte avance avec vous')
    expect(said).toContain("elle reste où vous l'avez mise")
    expect(said).toContain('elle revient sur vous et vous suit de nouveau')
    expect(said).toContain("Autour d'un lieu, elle ne bouge pas avec vous")
  })

  it('tells what opens without network and what does not, the request to keep the data, and the new versions', () => {
    expect(content.items.map((entry) => (entry.kind === HelpItemKind.Text ? entry.text.key : entry.sample))).toEqual([
      'help.homeScreen.firefox.text',
      'help.homeScreen.chrome.text',
      'help.homeScreen.safari.text',
      'help.homeScreen.same.text',
      'help.homeScreen.apart.text',
      'help.homeScreen.link.text',
      'help.homeScreen.erased.text',
      'help.homeScreen.back.text',
      'help.homeScreen.askedAgain.text',
      'help.homeScreen.private.text',
      'help.homeScreen.offline.text',
      'help.homeScreen.keepData.text',
      'help.homeScreen.updates.text',
      HelpSample.UpdateMessage,
    ])
  })

  it('names the update message by its words and its three parts (design evaluation rule 15)', () => {
    expect(helpPlainText(helpSampleName(HelpSample.UpdateMessage))).toBe('le message de mise à jour')
    expect(helpSampleParts(HelpSample.UpdateMessage).map(({ key }) => key)).toEqual([
      'help.sample.update.sign',
      'help.sample.update.end',
      'help.sample.update.tap',
    ])
  })
})
