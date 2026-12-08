# End-to-end tests

- `fixtures/` holds API responses built from the recorded OJP responses of `packages/ojp/test/fixtures/` by
  `pnpm --filter @nearby-departures/web build-api-fixtures`. Rebuild them after a change of the parser or of the
  departure window, never by hand. Each departure of operator `ojp:881` whose public code is in the TPG list
  gets its `lineColour`, as the server's departures service sets it: the script hands
  `apps/server/test/fixtures/tpg-lignes.html` to the server's `createLineColours` as a fresh cache, with a `fetch`
  that always fails, so tpg.ch is never called (decision 35).
- `packages/core/test/board-grouping.test.ts` also reads `stop-board.bel-air.json` and
  `stop-board.cornavin-tpg.json`, and `packages/core/test/board-attachment.test.ts` reads
  `nearby.cornavin-bel-air.json` and `nearby.cornavin-both.json`, and `packages/core/test/board-by-stop.test.ts`
  reads `nearby.cornavin-bel-air.json`, as recorded boards for the grouping, attachment and by-stop rules.
- Stop boards (`stop-board.*.json`) follow `GET /v1/stops/{stopId}/departures`, nearby boards (`nearby.*.json`)
  follow `POST /v1/nearby`. The stops of the boards are copied from the atlas file of 2026-11-18, with `Unknown`
  added to the modes of Annemasse, Place Deffaugt, as the server does for every stop outside Switzerland.
- A nearby board holds only the stops recorded at the same time, nearest first. It is not the full set of stops the
  server would find at that position: `nearby.cornavin-stations` has the Genève station but not the TPG stop
  19 m away, which was recorded 43 minutes earlier. `nearby.cornavin-both` has both, from the two recordings of
  80 results made together on 2026-11-19 at 07:29: the TPG one covers only the next 23 minutes or so, so the board
  has no bus or tram departure after that. `us6-by-stop.spec.ts` relies on it for its empty stop: 29 minutes after
  the recording, the last TPG departure (+23 min) is past the 5-minute departed window, so gare Cornavin has no
  departure left while the Genève station still has trains.
- `serveNearbyBoards` routes `/v1/nearby` to a fixture chosen by the latitude and the radius of the request (the
  first fixture otherwise), records each request's position and `Authorization` header, and sets the browser clock
  to the time of the first fixture. Each recorded request also holds its `radiusMeters` and `hiddenModes`.
  `serveNearbyBoard` serves a single fixture. `openActivated` opens the app through the activation link.
- Every nearby answer built from a fixture answers as the server does (`nearbyBoardAsTheServerAnswers`): it echoes
  the request's `hiddenModes` and leaves out the departures of those modes and the stops served only by them
  (`withoutHiddenModes`). It does not add the farther stops the server would find in their place. This holds for
  `serveNearbyBoards`, `serveBoardAgain`, `delayNearbyBoard`, `serveEmptyBoard` and `emptyBoardAnswer`, and for
  `answerWithBoardOfAge`, `boardAnswerOfAge`, `serveBoardOfAge` and `serveFreshBoard` (`announcements.ts`), so a
  mode toggle takes two answers, as in the app: the one of the old choice, then the one that covers the new.
  `hiddenModesOfRequest` reads the hidden modes a request asked for.
  `failNearbyRequestsWithNetworkError` and `failNearbyRequestsWithStatus` then make `/v1/nearby` fail; the
  browser clock keeps running.
- `serveStops` stands in for the stop search and the stop boards, from the stop boards it is given. Its
  `POST /v1/stops/search` is a fake: it reads the body with `stopSearchRequestSchema` (400 `InvalidRequest`
  otherwise, as the server answers), keeps the stops of those boards whose folded name holds the folded query, from
  2 characters, and, when the body holds a `position`, orders them nearest first (`distanceMeters`), ties in the
  order of the boards. The ranking of the real search (`apps/server/src/stop-index/search.ts`) is tested by the
  server tests, not here. `serveStops` returns the search bodies it answered (`q`, and `position` when sent);
  `isStopSearch` tells a stop search request and `stopSearchOf` reads its body. `/v1/stops/{stopId}/departures`
  answers the board whose first stop has that id, or 404 `InvalidRequest`. `installClock` sets the browser clock to
  the time of the first board; leave it off when `serveNearbyBoard` already set it.
  `failStopBoardRequestsWithStatus` then makes the stop boards fail.
- `controlStopSearches` records the query of each stop search (`queries`), waits 200 ms, then answers with the
  `failWith` answer, or falls back to the route behind it once `answerFromTheStopList` is called. Register it after
  `serveStops`, whose search route it falls back to.
- The app gives up on any API request after 10 s (`requestDeadlineMilliseconds`) and shows the network failure. The
  deadline is a page timer, so it follows the installed clock: a test that holds a request (`holdNearbyRequests`,
  `heldStopBoards`) releases it before it moves the clock 10 s on.
- `page.clock.install`, which the fixture helpers call, also replaces `performance.mark`, so `timing.spec.ts`
  serves its own board of the current time and installs no clock.
- `expectNoViolations` (`axe.ts`, used by `accessibility.spec.ts`, `002-accessibility.spec.ts` and `header.spec.ts`)
  grows the viewport to the whole scrolled content before each axe run (the board's `.board-scroller`, and since 002
  Aide's `.help-body` and À propos's `.about-body`), so that axe can decide the contrast of every line, and fails on
  undecided contrast as on a violation.
- The pull-to-refresh tests send real touch events through the Chrome DevTools Protocol, so that native scrolling
  takes part as it does on a phone.
- `gestures.ts` holds those touches: `swipe` (vertical) and `swipeBetween` (any two points) go down, move in 12 steps
  and lift at once; `holdTouch` keeps the finger down for `moveBy` (relative to its start) and `lift`. `holdRow`
  puts the finger on the middle of a row's `.way-out-row`, 16 px inside the 48 px edge band on the side the row
  leaves (`SwipeStart.InsideTheRow`), or inside a band (`LeftEdgeBand`, `RightEdgeBand`); `swipeRow` holds, moves by
  `dx` (and `dy`) and lifts. A row swipe rests 120 ms before it lifts: an instant lift ends in a fling, and Chrome
  swallows the next tap that stops it.
- `hide-lines.ts` holds the 002 hidden-line helpers (User Story 6): the stored copies `tram14` and `absentBus1` (a
  line absent from the Bel-Air board), `rowsOfLine`, `byLineRowsOfLine` and `byStopRowsOfLine`, the badge button
  `lineActionsControl`, `hideLineControl` (« Masquer la ligne »), Paramètres' `showLineControl`, `hiddenLinesHeading`,
  `hiddenLinesList`, `hiddenLineItems`, `boardNotice`, `swipeUnderlay` and `swipeChip`; `pastThePoint` and
  `beforeThePoint` give a swipe 40 px past or 60 px short of half the row width, and `rowOffsetOf` reads the row's
  `translateX`; `openWithHiddenLines` seeds a store with hidden lines (`hiddenLinesOfFixture` builds them from a
  fixture), and the `open…` helpers open the screens that `002-accessibility.spec.ts` and `large-text-screens-002.ts`
  share (Paramètres with two hidden lines, the line strip, the notice, every line hidden at Annemasse, the "by stop"
  group of the Genève station with its train lines hidden).
- Specs import `test` and `expect` from `./api-fixtures.ts`: any `/v1/*` or `/health` call that a test does not
  route is blocked (`blockUnroutedServerCalls`), any request to another origin than the app's is blocked for the
  whole context, popups included (`blockOtherOrigins`, 002), and the E2E dev server runs in the `e2e` mode, without
  the proxy to a local server, so an E2E run can never reach the real server, OJP, tpg.ch or a link of À propos. A
  test that taps an external link routes that one URL to a local stub page in its own context. Every page's routes end
  with the test (`endRoutesWithTheTest`, docs/debt.md D58): no answer starts after it, and the error of one still
  running then is ignored.
- `row-layout.ts` measures the rows against the DOM of FR-011a (`li.way-out > .way-out-row`, `.way-out-times >
  .time-group`; since 002 G11 the grid of a row is its `.way-out-row`, which the swipe moves over its underlay):
  - `fullRowsShown` counts the rows whose box lies inside the visible part of the board scroller;
  - `timesLayoutOf` reads a row's time cells (`li > .way-out-row > .way-out-times > .time-group > *`) from element
    boxes only:
    - `lines`: a cell starts a new line when its top is at or below the lowest bottom of the line above;
    - `besideDestination`: the first cell overlaps `.way-out-row > .way-out-main` vertically, so the times have not
      dropped under the destination;
    - `withinRow`: every cell ends at most 0.5 px past the right edge of the row's content box, so no time spills
      out of the row;
    - `freePixels`: the largest right margin, in 0.25 px steps up to 64 px, that the row takes while its cells stay
      on one line, beside the destination and within the row. It counts the spare width of the times column and the
      room of the destination column above its minimum. It is 0 when the row does not fit at rest;
  - `rowTo` finds the row of a line code and a destination, and `departureCells` its own departure tokens (not those
    of the other stops it reveals); `expectTheByLineView` asserts that the by-line view is the one shown;
  - `openFreshBoardAt` opens a fixture with the browser clock a number of seconds after its recording, served with
    a `generatedAt` of the page time (`serveFreshBoard`), so the board stays fresh.
- `late-fourth-times.ts` builds the two-hub board with rows 9 and 10 rebuilt: 3 departures too late for the walk,
  then a 4th beyond 30 minutes, shown as a clock time. The rows below are left out. `answerWithBoardOfAge` serves
  any board object fresh, and `fixtureGeneratedAt` reads a fixture's time.
- `expectTheShippedFace` (`fonts.ts`) checks that the four weights of the shipped subset are loaded and that no
  fallback face was served; call `watchFaces` before the page opens.
- `002-motion.spec.ts` reads the computed transitions of the menu bars and the animation of the menu panel, counts
  the row swipe's `swipe-back` and `slide-out` animations, and holds every 002 motion check.
- `motion.ts` (FR-035, `motion.spec.ts`) records every Web Animation an element starts (`recordCreatedAnimations`
  wraps `animate` before the page loads), with its `id` (`leave`, `arrive`, `sweep`, and the row swipe's `swipe-back`
  and `slide-out`), the `data-departure` of the closest element that has one, the classes of the closest departure
  token or departed mark (of the target itself otherwise), and the row it belongs to, so finished animations are
  still counted. "arrive" plays on the pill's `time`, "leave" on the departed mark. A `LeavingDeparture` names a
  row's earliest shown departure in a fixture; `runClockUntilDeparted` advances the installed clock in 3 s steps,
  under the board's 15 s tick, until that departure becomes the row's departed mark. `fastForwardTo` jumps the clock
  in one step, and `outlineTransitions` lists the elements whose computed transition can animate the outline.
- `withoutNewMotion` (`animations.ts`) runs a measure with reduced motion emulated, after the running finite animations
  end, then puts the motion preference back: the axe gate (`axe.ts`) and the target probe (`targets.ts`) use it, so a
  departure leaving during the measure never moves a cell or fades its contrast. `targets.ts` holds
  `targetsSmallerThanMinimum`, which scrolls each target to the centre and probes its centre lines (its hit area
  includes an absolute `::before` or `::after`, translated as its computed `transform` says), and
  `targetsSmallerThanMinimumWhereTheyStand`, the same probe for the targets of a selector without scrolling (a star
  at the top edge of the board); `cut-text.ts` lists cut or sideways text; `large-text-screens.ts` lists the screens
  of the large-text test as entries (`name`, `open`): the 20 of 001, then the 002 entries of
  `large-text-screens-002.ts` (Paramètres, the open menu, the favourite star, the states of Page d'accueil, Favoris
  and a favourite's board from `start-screens.ts`, the hidden lines, Aide and À propos), those of 003 and of 006
  (`large-text-screens-006.ts`: the activation's field and its refusals, « Remplacer mon activation », the message of an
  opened link, the scan's view and the camera's refusals), which `accessibility.spec.ts` audits too.
  Its `holdTheTime` freezes `Date.now` so a minute tick never moves a board mid-probe. `openNoStopNearby` and
  `openNoStopWithTwoModesHidden` (hidden in Paramètres, then back) open the no-stop card.
- Shared locators and steps: `cardTitle` (the `.state-title` of any card), `stateTitle` (a card heading by level and
  name), `cardAction`, `firstCardAction`, `showAllModes` (the card's "Afficher tous les modes"), `rows` and `rowsOfMode`
  (the rows whose badge names a mode), `stopGroups` (the "by stop" view), `searchResultList` and `searchResults` (the
  open button of each result, never its star) live in `announcements.ts`. The menu and Paramètres live in `header.ts`:
  `menuControl` (the last control of every header), `menuPanel` (the navigation « Menu »), `menuEntry`,
  `settingsHeading`; `openTheMenu` taps the control and waits for the panel; `openSettings` opens the menu, picks
  Paramètres and waits for its focused `h1`; `backFromSettings` goes back with `page.goBack()` and waits for the focus
  on the menu control of the screen below; `hideModes` taps each mode off in Paramètres and waits for its toggle to say
  so. `tapShowAllModesWhileTheAnswerIsHeld` (`announcements.ts`) holds the nearby requests, taps "Afficher tous les modes", checks that the
  focus stays on it, and returns the hidden modes the new request asked for with a `release` for its answer.
- `favourites.ts` holds `favouriteToggle` (a star by its stop name), `refusedMark`, `messageStrip`,
  `plainpalaisFavourite` (the stored copy of Plainpalais), `searchFromTheCard`, `openSearchResults` and
  `openSearchResultsWithEveryWriteRefused` (both with the location denied, so the card offers the search),
  `openSearchResultsWithOneStarPressed` (3 results for « ge », Plainpalais marked) and `openSearchWithARefusedStar`.
  `row-layout.ts` also holds `fullByStopRowsShown`, the count of `fullRowsShown` for the rows of the "by stop" view.
- `store.ts` seeds and reads the 002 client store in `localStorage`: `seedStoredText` writes a text before the page
  loads, only when no store is there yet (so a reload keeps what the app wrote), `seedClientStore` first checks that
  the store reads back as itself, and `readStoredClientStore` and `storedText` read what the app kept. It also holds
  `refuseEveryStorageWrite` (every `setItem` throws, as a full or refused storage does), and
  `controlStorageWrites` with `setStorageWritesRefused`, which refuse the writes of `localStorage` from a chosen step
  on (a remove that succeeds, then an undo that is refused). `relaunch` ends the page's routes, closes it and opens
  the app on a fresh page of the same context, whose unrouted server calls are blocked as the fixture's are
  (`blockServerCalls`). Its first history entry is `about:blank`, as on the fixture's page, so back from Page
  d'accueil lands there; `history.ts` holds `pushHistoryEntry` with `goneStopHistoryEntry` (an entry of the 002
  history envelope for a stop gone from the list).
- `requests.ts` records every request of a page (`recordRequests`: method, URL and JSON body), keeps the `/v1` ones
  (`apiRequestsOf`), and lists the bodies that break the strict request schemas of core or that a `GET` should not
  carry (`bodyProblemsOf`), so a privacy test can check that no favourite id or hidden line leaves in a body.
  `expectNearbyRequestsToStayAt` waits a quiet half second for any further `/v1/nearby` request and checks the
  count of the recorded ones.
- `start.ts` holds the 002 start helpers: the favourite copies (`vernierFavourite`, `cornavinFavourite`,
  `goneFavourite`, whose board answers 404, `morningFavourites` = Plainpalais and Vernier village,
  `threeFavourites`, `thirtyFavourites`), `storeOf`, `seedFavourites` and `favouriteChoice` for a seeded store,
  `serveTheMorning` (`nearby.cornavin-stations` with the clock at its time, 07:15:13, and the Plainpalais and Vernier
  boards recorded a few seconds before it, so every board is live) and `openWithFavourites`; the locators of Page
  d'accueil, Favoris and the list (`startHeading`, `nearbyChoice`, `startSearch`, `favouriteOpen`, `favouriteNames`,
  `removedMark`, `editControl`, `moveUpControl`, `moveDownControl`, `removeControl`, `undoRow`, `undoControl`), the
  house (`homeLead`, the leading control; `homeControl`, the own control of a board opened from Favoris);
  `relaunchOffline`, a relaunch whose `/v1` requests fail as offline with `navigator.onLine` false and the clock a
  given time after the page's; `storedReopenChoice` and `keptFavouriteBoardStop` read the stored reopen board.
  `start-screens.ts` opens the states of Page d'accueil, Favoris and a favourite's board that
  `002-accessibility.spec.ts` and `large-text-screens-002.ts` share. `history.ts` also holds `shownHistoryEntry`.
- `start-scenarios.ts` holds the shared steps of the start-screen specs: `takeTheDirectWay` (the house, the menu's
  Page d'accueil, or back) by `StartWay`, `openVernierThrough` (Page d'accueil, Favoris or the search, by
  `ReachedThrough`), `leaveTheAppAfter` (`NearbyReopen`), `showTheStopBoardWithoutAnAnswer` (`NoAnswerOnScreen`),
  `expectTheStartScreenListing` and `searchFromTheNearbyHeader`.
- `menu-screens.ts` lists the screens the menu specs open (`MenuScreen`: the live nearby board, its locating,
  location-denied and offline cards, the activation screen, a stop board, the search, Paramètres, Page d'accueil,
  Favoris, Aide and À propos) with `openMenuScreen`, `menuScreenName`, `currentMenuEntryOf` (the entry marked
  `aria-current` there) and `menuEntryNames` (the five entries in the order of FR-017). `header.ts` also holds
  `changeAModeInThreeTaps` (menu, Paramètres, Train), the SC-007 path.
- `help-about.ts` holds the 002 Aide and À propos helpers: `helpHeading`, `aboutHeading`, `helpChapterTitles` (the
  chapter titles in order, from the `help.*.title` keys), `helpChapterToggle`, `helpChapterBody`, `helpChapterTerm`,
  `helpExample` (a figure « Exemple : … »), `helpExamples` and `helpExampleNamesByChapter` (the live examples of each
  chapter, T133), `authorLink` and `authorLinkUrl` (`AuthorLink`, the URLs of FR-020),
  `licenceToggle` and `licenceText` (`Licence`), `webPackageVersion` (the version of `apps/web/package.json`), and
  the `open…` helpers that `002-accessibility.spec.ts` and `large-text-screens-002.ts` share (Aide with a chapter
  open, À propos with a licence open).
- `fed-positions.ts` (`feedPositions`, before the page loads) replaces the phone's position: the watch gives the first
  point, then only what `tellPosition` gives (point, accuracy, age) and the failures of `loseThePosition`. Positions are
  dated by the page's clock: hold it (`holdTheClock` of `follow.ts`) to read the marker and the map at a chosen moment.
- `follow.ts` reads the follow mode: the lamp, the marker's distance from the centre, the middle third, and `groundAt`,
  the place on screen of a stop far from the rider (`stopAwayFromTheRiderId`): the letters of a stop close to the marker
  may be grouped when it moves.
- `geolocation-calls.ts` (`countGeolocationCalls`, before the page loads) logs, in order, each `getCurrentPosition`,
  each `watchPosition`, each `clearWatch` and each `/v1/nearby` fetch (`positionLog`); `geolocationCalls` counts the
  position calls, `runningWatches` the watches still running.
- The map (feature 003). `map-fixtures.ts`: `serveMap` answers `/v1/map-stops` from `fixtures/map-stops.*.json`,
  filtered by the asked box with the server's own `findMapStops`, and `/v1/map/tiles/*` from the 19 tiles recorded
  once in `fixtures/map-tiles/` (its README says which and how); any other tile gets what the server answers, 404
  outside the covered area and 503 `MapUnavailable` inside it. The map stops are rebuilt by
  `pnpm --filter @nearby-departures/web build-map-fixtures`, never by hand; the tests never call OpenStreetMap.
- `map.ts`: `openTheBoardWithTheMap`, `expectTheMapDrawn` (the real map is drawn, up to 20 s), the locators of the
  control, the panel and the markers (by the app's `data-map-marker` and `data-map-stop-id` marks), the drag and
  pinch gestures, `mapRequestPattern` (what counts as "the map was asked for": the library, the modules loaded with
  it, the glyphs, `/v1/map`), and `letTheListSettle`: the app ignores taps on the list for 300 ms after the list
  moved, so a test that taps a row or a card action right after the map panel changed height waits with it first.
- The map is drawn by the machine's graphics chip (`--use-angle=gl-egl` in `playwright.config.ts`), about 2.5
  times faster than on the processor; `E2E_RENDERER=cpu pnpm e2e` goes back to the processor (SwiftShader), which
  draws the same map. A test that passes only on the slow renderer taps too early: fix the test.
- `place.ts` (a point chosen on the map: `aimAway`, `chooseAPlace`, the band, the request bodies),
  `saved-places.ts` (a store seeded with places, the favourites rows of a place, the rename form, the shortcut) and
  `line-screen.ts` (the line screen opened from a row).
- **The installed app** (004 G7, research R6): the specs of `installed/` run against three real builds that a small Node
  server (`installed-server.ts`, port 4318) serves, never against the development server; the project `installed`
  (Chromium, one test at a time, `workers: 1`) runs them, and the `light` and `dark` projects ignore `installed/` and
  block workers. The second `webServer` makes the three builds (`installed-builds.ts`: the app's own number, then two
  test numbers through the modes `installed-0.99.2` and `installed-0.99.3`, which swap `src/about/app-version.ts` for
  `installed-app-version.ts`) into `installed-builds/<first|second|third>/dist`, never into `dist/`, then starts the
  server. The server decodes each path as the real server does, and answers it with the `Cache-Control` of 004's
  `contracts/api.md`, a missing file with 404 (never the page), a navigation to an unknown path with the page (the
  server's own rule: a `GET` whose `Accept` names `text/html`, `/v1` and `/health` left to the server), `/health` with
  the build online, and `/v1` from the fixtures (`nearby.bel-air`, the stop boards, the map tiles of
  `fixtures/map-tiles/`; 404 otherwise), or with 503 in error mode; the build's `/assets/` files can be refused with
  503 or held unanswered (`answerFilesWith`, 004 G9: a failed or slow download of a new version); once `/sw.js` has
  been served, the page and the navigations can come from another build (`answerTheBuildsPageOnceTheWorkerIsServed`,
  005 G2: an install that overlaps a deployment, `docs/debt.md` D64); it counts the requests by path.
  `installed-control.ts` drives it: an automatic fixture puts it back on the first build, its counts
  at zero, `/v1` and the files normal (held answers released), the page from the build online, before each test;
  `putOnline`, `answerDataWith`, `answerFilesWith`, `answerTheBuildsPageOnceTheWorkerIsServed`, `requestCounts`,
  `resetTheTestServer`; `installed-pages.ts` reads a page's module script and a build's (`appScriptOf`,
  `builtAppScriptOf`); `openUnderTheWorker`
  opens again until the page is controlled (a new open right after the worker turned `activated` can be uncontrolled,
  research R6). Every `pnpm e2e` makes the three builds, a few seconds. Run the specs alone: `pnpm e2e
  --project=installed`, or one spec: `pnpm e2e --project=installed e2e/installed/offline.spec.ts`. The specs:
  `offline` (without network), `never-data` (what the worker never answers or keeps), `install` (the manifest, the
  icons, the bar colours, the installed window), `update` (new versions, the update band, a part that fails to
  load) and `integrity` (005 G2: an install that receives another version's page fails whole).
- **The activation** (006 G5): `activation.ts` holds the locators of the two fields and of their notes, `activateWith`
  and `replaceWith` (fill, then confirm), `storedText` and `storedToken` (what the phone keeps), `answerAccessChecks`
  (the answers of `GET /v1/access`, with the tokens it was asked for), `openTheRefusedBoard` (our server refuses the
  first token and accepts `newAccessToken`) and `openTheActivatedAppWithALink`, which leaves the page first: the same
  address with another fragment is no new load.
- **The scan** (006 G6): `camera.ts` replaces `getUserMedia` before the page loads (`standInForTheCamera`): a canvas
  stream that draws a code made by `qr`'s encoder, one of the refusal errors, or a camera held until
  `giveTheHeldCamera`. `showTheCode` changes the code in front of the camera, `cameraUse` tells how often it was asked
  for and the state of its tracks, and `expectTheCameraReleased` waits one second at most for every track to end
  (SC-002). `withoutCameraInPages` takes the browser's camera interface away. No real camera is ever opened.
- **The batch on WebKit** (006 G7, FR-020): the projects `webkit` (an iPhone 15 in portrait) and `webkit-landscape` run
  only the tests tagged with `alsoOnWebkit` and `alsoOnWebkitTurned` (`webkit-tags.ts`): the activation, the scan
  without its reading, the board and the map drawn. It is the engine, never an iPhone. A tagged test uses no Chromium
  protocol helper and no clipboard permission (`copyInThePage` copies with the keyboard), and no canvas stream played in
  a video: WebKit plays none, so `startScanning` is for Chromium and `openTheScanWithItsCamera` for both. Alone:
  `pnpm e2e --project=webkit --project=webkit-landscape`, under two minutes. Each of the two projects runs one test at a
  time (`workers: 1`), so that the laptop stays usable.
- **The screen's edges** (006 G7): `insets.ts` sets the system's insets through Chromium's protocol (`setScreenInsets`)
  and lists the controls and the texts that fall under them, at the start or the end of every scroller
  (`partsInTheInsets`). `006-us3-insets.spec.ts` runs it on every entry of `large-text-screens.ts`.
