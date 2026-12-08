import { BoardScreenState, knownTransportModes, SearchRadius, TransportMode } from '@nearby-departures/core'
import { ApiOutcome } from '../api/api-client.ts'
import { UpdateBandStill } from '../app/update-message.tsx'
import { ageText } from '../board/data-age.tsx'
import { FailureBanner } from '../board/failure-banner.tsx'
import { nearbyActions } from '../board/state-actions.ts'
import { FavouriteRow, UndoRow } from '../favourites/favourite-rows.tsx'
import { MenuEntries } from '../menu/app-menu.tsx'
import { MenuEntry } from '../menu/menu-entry.ts'
import { ModesSection } from '../settings/modes-section.tsx'
import { HiddenLinesSettings } from '../settings/hidden-lines-settings.tsx'
import { StartChoices } from '../start/start-choices.tsx'
import { type FailureContext, stateMessageOf } from '../states/state-copy.ts'
import { StateCard } from '../states/state-message.tsx'
import { bannerOf } from '../states/status-banner.ts'
import { sampleNearbyChrome } from './help-board-examples.tsx'
import { HelpSample } from './help-chapters.ts'
import { HelpExample } from './help-example-frame.tsx'
import { helpSampleNow, nothing, refused, sampleFavourites, sampleMinute } from './help-example-data.ts'

const offlineContext: FailureContext = {
  failure: { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline },
  failedAt: helpSampleNow,
  deviceOnline: false,
}

export function StartExample() {
  const [first] = sampleFavourites

  return (
    <HelpExample sample={HelpSample.Start}>
      <StartChoices onNearby={nothing} onSearch={nothing} />
      <ul className="favourites-list">
        {first === undefined ? null : (
          <FavouriteRow
            favourite={first}
            index={0}
            count={1}
            editing={false}
            onOpen={nothing}
            onMove={nothing}
            onRemove={nothing}
          />
        )}
      </ul>
    </HelpExample>
  )
}

export function FavouritesEditingExample() {
  const [first, second, removed] = sampleFavourites
  const kept = [first, second].filter((favourite) => favourite !== undefined)

  return (
    <HelpExample sample={HelpSample.FavouritesEditing}>
      <ul className="favourites-list">
        {kept.map((favourite, index) => (
          <FavouriteRow
            key={favourite.id}
            favourite={favourite}
            index={index}
            count={kept.length}
            editing
            onOpen={nothing}
            onMove={nothing}
            onRemove={nothing}
          />
        ))}
        {removed === undefined ? null : <UndoRow removed={{ favourite: removed, index: 2 }} onUndo={nothing} />}
      </ul>
    </HelpExample>
  )
}

export function MenuExample() {
  return (
    <HelpExample sample={HelpSample.Menu}>
      <div className="help-example-menu">
        <MenuEntries current={MenuEntry.Settings} onPick={nothing} />
      </div>
    </HelpExample>
  )
}

export function SettingsExample() {
  return (
    <HelpExample sample={HelpSample.Settings}>
      <ModesSection
        shownModes={knownTransportModes.filter((mode) => mode !== TransportMode.Boat)}
        notKept={false}
        onChange={nothing}
      />
      <HiddenLinesSettings
        hiddenLines={[{ lineIds: ['help:tram-12'], lineCode: '12', mode: TransportMode.Tram }]}
        onShowLine={refused}
      />
    </HelpExample>
  )
}

export function UpdateMessageExample() {
  return (
    <HelpExample sample={HelpSample.UpdateMessage}>
      <UpdateBandStill />
    </HelpExample>
  )
}

export function BannerExample() {
  const banner = bannerOf(BoardScreenState.Offline, offlineContext, ageText(3 * sampleMinute))

  return (
    <HelpExample sample={HelpSample.Banner}>
      {banner === undefined ? null : <FailureBanner banner={banner} busy={false} onRetry={nothing} />}
    </HelpExample>
  )
}

export function StatesExample() {
  const noStop = stateMessageOf(BoardScreenState.NoStopNearby, undefined, {
    radius: SearchRadius.Nearby,
    hiddenModes: [],
    aroundPlace: false,
  })
  const offline = stateMessageOf(BoardScreenState.Offline, offlineContext)

  return (
    <HelpExample sample={HelpSample.States}>
      {noStop === undefined ? null : (
        <StateCard
          message={noStop}
          actions={nearbyActions(BoardScreenState.NoStopNearby, sampleNearbyChrome, nothing, [])}
        />
      )}
      {offline === undefined ? null : (
        <StateCard
          message={offline}
          actions={nearbyActions(BoardScreenState.Offline, sampleNearbyChrome, nothing, [])}
        />
      )}
    </HelpExample>
  )
}
