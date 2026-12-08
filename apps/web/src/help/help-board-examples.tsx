import {
  BoardScreenState,
  BoardView,
  knownTransportModes,
  Reach,
  SearchRadius,
  type StopCopy,
} from '@nearby-departures/core'
import { StartScreenWay } from '../app/use-screen-history.ts'
import { BoardKind, type NearbyChrome, type StopChrome } from '../board/board-chrome.ts'
import { boardHeader, type HeaderParts } from '../board/board-header.tsx'
import { StopGroups } from '../board/stop-groups.tsx'
import { ViewSwitch } from '../board/view-switch.tsx'
import { WayOutRow } from '../board/way-out-row.tsx'
import { SearchResult } from '../search/search-screen.tsx'
import { HelpSample } from './help-chapters.ts'
import { HelpExample } from './help-example-frame.tsx'
import {
  helpSampleNow,
  nothing,
  refused,
  sampleBelAirBoard,
  sampleBelAirStop,
  sampleNearbyBoard,
  sampleStopsById,
  sampleWayOut,
} from './help-example-data.ts'

export const sampleNearbyChrome: NearbyChrome = {
  kind: BoardKind.Nearby,
  onStartScreen: nothing,
  onSearch: nothing,
  onRetryPosition: undefined,
  radius: SearchRadius.Nearby,
  onWidenRadius: nothing,
  onBoardShown: nothing,
  boardView: BoardView.ByLine,
  onBoardViewChange: nothing,
  viewNotKept: false,
  modesNotKept: false,
  shownModes: [...knownTransportModes],
  onShownModesChange: nothing,
  hiddenLinesHere: [],
  stopsOnlyHidden: [],
  onHideLine: refused,
  onShowLines: refused,
}

const belAirCopy: StopCopy = {
  id: sampleBelAirStop.id,
  name: sampleBelAirStop.name,
  modes: sampleBelAirStop.modes,
}

const sampleStopChrome: StopChrome = {
  kind: BoardKind.Stop,
  stopId: belAirCopy.id,
  stopName: belAirCopy.name,
  favourite: belAirCopy,
  startWay: StartScreenWay.Back,
  onMarked: undefined,
  onBack: nothing,
  onBackToStart: nothing,
  onStartScreen: nothing,
  onSearch: nothing,
  onBoardShown: undefined,
}

function liveHeaderParts(withViewSwitch: boolean): HeaderParts {
  return {
    state: BoardScreenState.Live,
    held: true,
    dataTime: { generatedAt: sampleNearbyBoard.generatedAt, now: helpSampleNow },
    viewSwitch: withViewSwitch ? <ViewSwitch view={BoardView.ByLine} onChange={nothing} /> : null,
    showsSearch: true,
    onRefresh: nothing,
  }
}

export function RowExample() {
  return (
    <HelpExample sample={HelpSample.Row}>
      <ul className="departures">
        {sampleWayOut === undefined ? null : (
          <WayOutRow
            wayOut={sampleWayOut}
            stops={sampleStopsById}
            now={helpSampleNow}
            reach={Reach.FromRider}
            expanded={false}
            onToggleOtherStops={nothing}
          />
        )}
      </ul>
    </HelpExample>
  )
}

export function LineActionsExample() {
  return (
    <HelpExample sample={HelpSample.LineActions}>
      <ul className="departures">
        {sampleWayOut === undefined ? null : (
          <WayOutRow
            wayOut={sampleWayOut}
            stops={sampleStopsById}
            now={helpSampleNow}
            reach={Reach.FromRider}
            expanded={false}
            onToggleOtherStops={nothing}
            onHideLine={refused}
            actionsOpenAtStart
          />
        )}
      </ul>
    </HelpExample>
  )
}

export function StopGroupExample() {
  return (
    <HelpExample sample={HelpSample.StopGroup}>
      <StopGroups board={sampleBelAirBoard} now={helpSampleNow} reach={Reach.FromRider} hiding={undefined} />
    </HelpExample>
  )
}

export function NearbyHeaderExample() {
  return (
    <HelpExample sample={HelpSample.NearbyHeader}>{boardHeader(sampleNearbyChrome, liveHeaderParts(true))}</HelpExample>
  )
}

export function StopHeaderExample() {
  return (
    <HelpExample sample={HelpSample.StopHeader}>{boardHeader(sampleStopChrome, liveHeaderParts(false))}</HelpExample>
  )
}

export function SearchResultExample() {
  return (
    <HelpExample sample={HelpSample.SearchResult}>
      <ul className="search-results">
        <SearchResult stop={sampleBelAirStop} onPick={nothing} />
      </ul>
    </HelpExample>
  )
}
