import {
  BoardScreenState,
  type KnownTransportMode,
  knownTransportModes,
  SearchRadius,
  TransportMode,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { appName } from '../../src/app-name.ts'
import { numberText } from '../../src/i18n/number.ts'
import { t } from '../../src/i18n/t.ts'
import {
  availableAgainAt,
  type FailureContext,
  filterEmptiedAnnouncementOf,
  LoadingStep,
  searchNoResultOf,
  StateIcon,
  stateMessageOf,
  StateTone,
  stopBoardAnnouncementOf,
  stopStateMessageOf,
  TitleForm,
} from '../../src/states/state-copy.ts'
import { contextOf, failed, offline, serverError, stopIndexLoading, unreachable } from '../support/failure-contexts.ts'

function nearby(hiddenModes: readonly KnownTransportMode[], radius = SearchRadius.Nearby, aroundPlace = false) {
  return { radius, hiddenModes, aroundPlace }
}

const busAndTramShown: KnownTransportMode[] = [TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport]
const trainHidden: KnownTransportMode[] = [TransportMode.Train]

describe('stateMessageOf: the title / text / more model (handoff §4, FR-023)', () => {
  it('shows no message for a live board', () => {
    expect(stateMessageOf(BoardScreenState.Live, undefined)).toBeUndefined()
  })

  it.each([
    [
      BoardScreenState.NotActivated,
      {
        icon: StateIcon.Key,
        tone: StateTone.Brand,
        title: t('state.notActivated.title'),
        text: t('state.notActivated.textNoCamera', { app: t('app.name') }),
      },
    ],
    [
      BoardScreenState.Locating,
      {
        icon: StateIcon.AroundMe,
        tone: StateTone.Quiet,
        title: t('state.locating.title'),
        text: t('state.locating.text'),
        currentStep: LoadingStep.Position,
        showsPlaceholders: true,
      },
    ],
    [
      BoardScreenState.Loading,
      {
        icon: StateIcon.Live,
        tone: StateTone.Quiet,
        title: t('state.loading.title'),
        text: t('state.loading.text'),
        currentStep: LoadingStep.Departures,
        showsPlaceholders: true,
      },
    ],
    [
      BoardScreenState.Stale,
      {
        icon: StateIcon.Live,
        tone: StateTone.Quiet,
        title: t('state.loading.title'),
        text: t('state.loading.text'),
        showsPlaceholders: true,
      },
    ],
    [
      BoardScreenState.LocationDenied,
      {
        icon: StateIcon.AroundMeOff,
        tone: StateTone.Sand,
        title: t('state.locationDenied.title'),
        text: t('state.locationDenied.text'),
        more: t('state.locationDenied.more'),
      },
    ],
    [
      BoardScreenState.NoPositionFix,
      {
        icon: StateIcon.AroundMe,
        tone: StateTone.Sand,
        title: t('state.noFix.title'),
        text: t('state.noFix.text'),
        more: t('state.noFix.more'),
      },
    ],
    [
      BoardScreenState.NoStopNearby,
      {
        icon: StateIcon.AroundMe,
        tone: StateTone.Sand,
        title: t('state.noStopNearby.title', { radius: '300' }),
        text: t('state.noStopNearby.text'),
        searchedRadius: SearchRadius.Nearby,
      },
    ],
    [
      BoardScreenState.EmptyBoard,
      {
        icon: StateIcon.Clock,
        tone: StateTone.Quiet,
        title: t('state.emptyBoard.title'),
        text: t('state.emptyBoard.text'),
      },
    ],
    [
      BoardScreenState.StopNotFound,
      {
        icon: StateIcon.PinOff,
        tone: StateTone.Sand,
        title: t('state.stopNotFound.title'),
        text: t('state.stopNotFound.text'),
      },
    ],
  ])('gives %s its icon, tone, title, text and more, and its loading step or searched radius', (state, message) => {
    expect(stateMessageOf(state, undefined)).toEqual(message)
  })

  it.each([
    [
      offline,
      {
        icon: StateIcon.Offline,
        tone: StateTone.Sand,
        title: t('state.offline.title'),
        text: t('state.offline.text'),
        more: t('state.offline.more'),
      },
    ],
    [
      unreachable,
      {
        icon: StateIcon.Warn,
        tone: StateTone.Warn,
        title: t('state.serverUnreachable.title'),
        text: t('state.serverUnreachable.text'),
      },
    ],
    [
      failed(BoardScreenState.ProviderUnavailable),
      {
        icon: StateIcon.Warn,
        tone: StateTone.Warn,
        title: t('state.providerDown.title'),
        text: t('state.providerDown.text'),
      },
    ],
    [
      serverError,
      {
        icon: StateIcon.Warn,
        tone: StateTone.Warn,
        title: t('state.serverError.title'),
        text: t('state.serverError.text'),
      },
    ],
    [
      stopIndexLoading,
      {
        icon: StateIcon.Clock,
        tone: StateTone.Quiet,
        title: t('state.stopIndexLoading.title'),
        text: t('state.stopIndexLoading.text'),
      },
    ],
    [
      failed(BoardScreenState.NotActivated),
      {
        icon: StateIcon.Warn,
        tone: StateTone.Warn,
        title: t('state.notActivated.refused.title'),
        text: t('state.notActivated.refused.text', { app: t('app.name') }),
      },
    ],
  ])(
    'gives each failure its icon, tone, title and text, as the prototype state table does (%#)',
    (context, message) => {
      expect(stateMessageOf(context.failure.state, context)).toEqual(message)
    },
  )

  it('writes the copy of the handoff, word for word', () => {
    expect(stateMessageOf(BoardScreenState.LocationDenied, undefined)).toMatchObject({
      title: 'Accès à la position refusé',
      text: 'Cherchez un arrêt par son nom.',
    })
    expect(stateMessageOf(BoardScreenState.NotActivated, undefined)).toMatchObject({
      title: 'Activation requise',
      text: `Pour utiliser ${appName}, il vous faut votre lien d'activation personnel. Collez-le ci-dessous.`,
    })
    expect(stateMessageOf(BoardScreenState.Offline, offline)).toMatchObject({
      title: 'Hors ligne',
      text: 'Pas de connexion au réseau.',
    })
    expect(stateMessageOf(BoardScreenState.ServerError, stopIndexLoading)).toMatchObject({
      title: 'Liste des arrêts en chargement',
      text: 'Réessayez dans un instant.',
    })
  })

  it('writes every state of the handoff word for word', () => {
    const copy = (state: BoardScreenState, context?: FailureContext) => {
      const message = stateMessageOf(state, context)

      return [message?.title, message?.text, message?.more]
    }

    expect(copy(BoardScreenState.NotActivated)).toEqual([
      'Activation requise',
      `Pour utiliser ${appName}, il vous faut votre lien d'activation personnel. Collez-le ci-dessous.`,
      undefined,
    ])
    expect(copy(BoardScreenState.Locating)).toEqual(['Localisation…', 'Recherche de votre position.', undefined])
    expect(copy(BoardScreenState.Loading)).toEqual([
      'Chargement des départs…',
      'Les prochains départs se chargent.',
      undefined,
    ])
    expect(copy(BoardScreenState.LocationDenied)).toEqual([
      'Accès à la position refusé',
      'Cherchez un arrêt par son nom.',
      "Pour retrouver les départs autour de vous, autorisez l'accès à la position dans les réglages du navigateur ou du téléphone.",
    ])
    expect(copy(BoardScreenState.NoPositionFix)).toEqual([
      'Position introuvable',
      'Cherchez un arrêt ou réessayez.',
      "Vérifiez que la localisation est activée, ou réessayez à l'extérieur.",
    ])
    expect(copy(BoardScreenState.NoStopNearby)).toEqual([
      'Aucun arrêt à moins de 300\u00A0m',
      'Élargissez la zone ou cherchez un arrêt par son nom.',
      undefined,
    ])
    expect(copy(BoardScreenState.EmptyBoard)).toEqual([
      "Aucun départ dans l'heure autour de vous",
      'Le tableau se met à jour tout seul.',
      undefined,
    ])
    expect(copy(BoardScreenState.StopNotFound)).toEqual([
      "Cet arrêt n'est plus dans la liste",
      'Cherchez-le à nouveau.',
      undefined,
    ])
    expect(copy(BoardScreenState.Offline, offline)).toEqual([
      'Hors ligne',
      'Pas de connexion au réseau.',
      'Les départs reviennent dès que le téléphone retrouve le réseau.',
    ])
    expect(copy(BoardScreenState.Offline, unreachable)).toEqual([
      'Serveur injoignable',
      'Le téléphone semble connecté, mais notre serveur ne répond pas.',
      undefined,
    ])
    expect(copy(BoardScreenState.ProviderUnavailable, failed(BoardScreenState.ProviderUnavailable))).toEqual([
      'Source des horaires en panne',
      "L'app fonctionne\u00A0: les départs reviennent dès que la source répond.",
      undefined,
    ])
    expect(copy(BoardScreenState.ServerError, serverError)).toEqual([
      'Problème de notre serveur',
      'Réessayez dans un instant.',
      undefined,
    ])
    expect(copy(BoardScreenState.ServerError, stopIndexLoading)).toEqual([
      'Liste des arrêts en chargement',
      'Réessayez dans un instant.',
      undefined,
    ])
    expect(stateMessageOf(BoardScreenState.QuotaReached, undefined)?.more).toBe(
      'Le tableau revient tout seul après cette heure.',
    )
    expect(stopStateMessageOf(BoardScreenState.EmptyBoard, undefined)?.text).toBe('Le tableau se met à jour tout seul.')
  })

  it('takes the decision-38 rewordings', () => {
    expect(stateMessageOf(BoardScreenState.Locating, undefined)?.text).toBe('Recherche de votre position.')
    expect(stateMessageOf(BoardScreenState.Loading, undefined)?.text).toBe('Les prochains départs se chargent.')
    expect(searchNoResultOf().text).toBe('Essayez un autre nom, ou seulement le début du nom.')
    expect(t('board.stopSub', { locality: 'Genève', status: t('board.stopNotFoundShort') })).toBe(
      'Genève · retiré de la liste',
    )
  })

  it('says the radius it searched when no stop is nearby, with a no-break space before the unit (FR-028)', () => {
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby([], SearchRadius.Wider))?.title).toBe(
      'Aucun arrêt à moins de 600 m',
    )
  })

  it('keeps the radius it searched for the rings, with or without hidden modes', () => {
    expect(
      stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby([], SearchRadius.Wider))?.searchedRadius,
    ).toBe(SearchRadius.Wider)
    expect(
      stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(trainHidden, SearchRadius.Widest))
        ?.searchedRadius,
    ).toBe(SearchRadius.Widest)
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby([]))?.searchedRadius).toBeUndefined()
  })

  it('asks to widen the area only while a wider radius exists (state.noStopNearby.textLast)', () => {
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby([], SearchRadius.Wider))?.text).toBe(
      'Élargissez la zone ou cherchez un arrêt par son nom.',
    )
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby([], SearchRadius.Widest))).toMatchObject({
      title: t('state.noStopNearby.title', { radius: numberText(1000) }),
      text: 'Cherchez un arrêt par son nom.',
    })
  })

  it('says when the data budget is available again, in Swiss time, from availableAgainAt', () => {
    const quota = contextOf({ state: BoardScreenState.QuotaReached, retryAfterSeconds: 1200 })
    expect(availableAgainAt(quota)).toBe('08:02')
    expect(stateMessageOf(BoardScreenState.QuotaReached, quota)).toEqual({
      icon: StateIcon.Clock,
      tone: StateTone.Sand,
      title: 'Quota de données atteint',
      text: 'Disponible à nouveau vers 08:02.',
      more: t('state.quota.more'),
    })
  })
})

describe('stateMessageOf: the empty and no-stop titles with hidden modes (owner decision 21, AS-9.6)', () => {
  it('names the shown modes when 1 or 2 modes are shown', () => {
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(busAndTramShown))).toMatchObject({
      title: 'Aucun arrêt de bus ou de tram à moins de 300 m',
      modesTitle: { form: TitleForm.Shown, hiddenModes: busAndTramShown },
    })
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby(busAndTramShown))?.title).toBe(
      "Aucun départ de bus ou de tram dans l'heure autour de vous",
    )

    const onlyTram: KnownTransportMode[] = [
      TransportMode.Bus,
      TransportMode.Train,
      TransportMode.Boat,
      TransportMode.CableTransport,
    ]
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby(onlyTram))?.title).toBe(
      "Aucun départ de tram dans l'heure autour de vous",
    )
  })

  it('names the hidden modes when 3 or more modes are shown', () => {
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(trainHidden))).toMatchObject({
      title: 'Aucun arrêt à moins de 300 m, trains masqués',
      modesTitle: { form: TitleForm.Hidden, hiddenModes: trainHidden },
    })

    const trainAndBoat: KnownTransportMode[] = [TransportMode.Train, TransportMode.Boat]
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby(trainAndBoat))?.title).toBe(
      "Aucun départ dans l'heure autour de vous, trains et bateaux masqués",
    )
  })

  it('keeps the radius and the last text of a widened search with hidden modes', () => {
    expect(
      stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(trainHidden, SearchRadius.Widest)),
    ).toMatchObject({
      title: 'Aucun arrêt à moins de 1\u202F000\u00A0m, trains masqués',
      text: 'Cherchez un arrêt par son nom.',
    })
    expect(
      stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(busAndTramShown, SearchRadius.Wider))?.title,
    ).toBe('Aucun arrêt de bus ou de tram à moins de 600\u00A0m')
  })

  it('names the hidden modes when, for a moment, the filter and the answer together leave no mode shown', () => {
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby(knownTransportModes))).toMatchObject({
      title: "Aucun départ dans l'heure autour de vous, bus, trams, trains, bateaux et transports à câble masqués",
      modesTitle: { form: TitleForm.Hidden, hiddenModes: knownTransportModes },
    })
  })

  it('keeps the plain title, without modes, when no mode is hidden', () => {
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby([]))).toEqual({
      icon: StateIcon.Clock,
      tone: StateTone.Quiet,
      title: t('state.emptyBoard.title'),
      text: t('state.emptyBoard.text'),
    })
  })

  it('never names modes on the other states', () => {
    expect(stateMessageOf(BoardScreenState.Loading, undefined, nearby(trainHidden))).not.toHaveProperty('modesTitle')
    expect(stateMessageOf(BoardScreenState.LocationDenied, undefined, nearby(trainHidden))).not.toHaveProperty(
      'modesTitle',
    )
  })
})

describe('filterEmptiedAnnouncementOf: a toggle that empties the board (Round 3, Focus and announcements)', () => {
  it('says the title alone when the title already names the hidden modes', () => {
    const message = stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(trainHidden))
    expect(message === undefined ? undefined : filterEmptiedAnnouncementOf(message)).toBe(
      'Aucun arrêt à moins de 300 m, trains masqués.',
    )
  })

  it('says the hidden modes once, then the title, when the title names the shown modes', () => {
    const message = stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby(busAndTramShown))
    expect(message === undefined ? undefined : filterEmptiedAnnouncementOf(message)).toBe(
      'Trains, bateaux et transports à câble masqués. Aucun arrêt de bus ou de tram à moins de 300 m.',
    )
  })

  it('says the title alone when no mode is hidden', () => {
    const message = stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby([]))
    expect(message === undefined ? undefined : filterEmptiedAnnouncementOf(message)).toBe(
      "Aucun départ dans l'heure autour de vous.",
    )
  })
})

describe('stopStateMessageOf: the stop board', () => {
  it('says the stop has no departure in the hour', () => {
    expect(stopStateMessageOf(BoardScreenState.EmptyBoard, undefined)).toEqual({
      icon: StateIcon.Clock,
      tone: StateTone.Quiet,
      title: "Aucun départ dans l'heure à cet arrêt",
      text: t('state.emptyStopBoard.text'),
    })
  })

  it('shares the other states with the nearby board, without modes', () => {
    expect(stopStateMessageOf(BoardScreenState.StopNotFound, undefined)).toEqual(
      stateMessageOf(BoardScreenState.StopNotFound, undefined),
    )
  })

  it('loads without the steps of the nearby board, which has a position to find first (prototype stopLoading)', () => {
    expect(stopStateMessageOf(BoardScreenState.Loading, undefined)).toEqual({
      icon: StateIcon.Live,
      tone: StateTone.Quiet,
      title: t('state.loading.title'),
      text: t('state.loading.text'),
      showsPlaceholders: true,
    })
  })

  it('reads its failure context, like the nearby board', () => {
    const quota = contextOf({ state: BoardScreenState.QuotaReached, retryAfterSeconds: 1200 })
    expect(stopStateMessageOf(BoardScreenState.Offline, unreachable)?.title).toBe(t('state.serverUnreachable.title'))
    expect(stopStateMessageOf(BoardScreenState.ServerError, stopIndexLoading)?.title).toBe(
      t('state.stopIndexLoading.title'),
    )
    expect(stopStateMessageOf(BoardScreenState.QuotaReached, quota)?.text).toBe('Disponible à nouveau vers 08:02.')
  })
})

describe('stopBoardAnnouncementOf: the stop board heard on arrival, with a keyed fallback', () => {
  it('names the stop without its locality', () => {
    expect(stopBoardAnnouncementOf('Genève, Bel-Air')).toBe('Départs de Bel-Air.')
  })

  it('falls back on a keyed text when the stop name is unknown', () => {
    const fallback = "Départs de l'arrêt choisi."
    expect(stopBoardAnnouncementOf('')).toBe(fallback)
    expect(stopBoardAnnouncementOf('Genève, ')).toBe(fallback)
    expect(stopBoardAnnouncementOf('   ')).toBe(fallback)
  })
})

describe('the cards around a place (T067, FR-010, design evaluation rules 22 and 44)', () => {
  const aroundAPlace = (hiddenModes: readonly KnownTransportMode[] = []) =>
    nearby(hiddenModes, SearchRadius.Nearby, true)

  it('never says « autour de vous » on the empty board of a place', () => {
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, aroundAPlace())?.title).toBe(
      "Aucun départ dans l'heure autour de ce lieu",
    )
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, aroundAPlace(busAndTramShown))?.title).toBe(
      "Aucun départ de bus ou de tram dans l'heure autour de ce lieu",
    )
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, aroundAPlace(trainHidden))?.title).toBe(
      "Aucun départ dans l'heure autour de ce lieu, trains masqués",
    )
  })

  it('keeps the wording of the rider on the empty board around the rider', () => {
    expect(stateMessageOf(BoardScreenState.EmptyBoard, undefined, nearby([]))?.title).toBe(
      "Aucun départ dans l'heure autour de vous",
    )
  })

  it('shows the pin on the no-stop card only around a place: around the rider it is the "around me" icon', () => {
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, aroundAPlace())?.icon).toBe(StateIcon.Pin)
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, nearby([]))?.icon).toBe(StateIcon.AroundMe)
    expect(stateMessageOf(BoardScreenState.NoStopNearby, undefined, aroundAPlace())?.title).toBe(
      'Aucun arrêt à moins de 300\u00A0m',
    )
  })

  it('shows no « Position » step while the board of a place loads: no position is looked for there', () => {
    expect(stateMessageOf(BoardScreenState.Loading, undefined, aroundAPlace())?.currentStep).toBeUndefined()
    expect(stateMessageOf(BoardScreenState.Loading, undefined, aroundAPlace())?.title).toBe(t('state.loading.title'))
    expect(stateMessageOf(BoardScreenState.Loading, undefined, nearby([]))?.currentStep).toBe(LoadingStep.Departures)
  })

  it('gives the cards about the position of the rider the "around me" icon, struck through when it is refused', () => {
    expect(stateMessageOf(BoardScreenState.Locating, undefined)?.icon).toBe(StateIcon.AroundMe)
    expect(stateMessageOf(BoardScreenState.NoPositionFix, undefined)?.icon).toBe(StateIcon.AroundMe)
    expect(stateMessageOf(BoardScreenState.LocationDenied, undefined)?.icon).toBe(StateIcon.AroundMeOff)
    expect(stateMessageOf(BoardScreenState.StopNotFound, undefined)?.icon).toBe(StateIcon.PinOff)
  })
})
