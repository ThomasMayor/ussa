import type { GeoPoint, KnownTransportMode, MapStop } from '@nearby-departures/core'
import { maximumMapTileZoom, minimumMapTileZoom } from '@nearby-departures/core'
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { ApiOutcome } from '../api/api-client.ts'
import { createInsetsReader, type Insets, insetsOver, sameInsets } from '../layout/insets.ts'
import { candidateOf } from './choose-point.ts'
import { type Compass, compassSupportOf, createCompass } from './compass.ts'
import {
  followAfter,
  type FollowedView,
  FollowEvent,
  FollowState,
  keepsTheZoomOnReturn,
  openingViewOf,
} from './follow-state.ts'
import { createMapCamera, type MapCamera } from './map-camera.ts'
import type { MapApi } from './map-chrome.ts'
import { createTileWatch, MapLoadEvent, tileKeyOf, type TileView } from './map-load-state.ts'
import { createStopsObstacle } from './map-obstacle.ts'
import { mapOptionsOf, mapSourceId, mapTileSizePixels, tileOfEvent } from './map-options.ts'
import { type MapOrigin, MapOriginKind, type RiderOrigin } from './map-origin.ts'
import { movesWithoutMotion } from './map-panel.tsx'
import { createPlaceLayer, createRiderLayer, type PlaceLayer, type RiderLayer } from './map-rider-layer.ts'
import { createStopLayer, type StopLayer } from './map-stop-layer.ts'
import { createMapStopsQuery, type MapStopsKind, type MapStopsState } from './map-stops-query.ts'
import { mapStyleOf, oneWayArrowImage } from './map-style.ts'
import { arrowImageOf, darkScheme, themeNow } from './map-theme.ts'
import { closestZoomOf, mapOpeningOf, metersPerPixelAt, showsStopsAt, stopsBoxOf } from './map-view-model.ts'

setWorkerUrl(workerUrl)

export interface MapViewInputs {
  origin: MapOrigin
  hiddenModes: readonly KnownTransportMode[]
  boardStopIds: readonly string[]
  emPixels: number
}

export interface MapViewOptions {
  container: HTMLElement
  inputs: MapViewInputs
  keptView: FollowedView | undefined
  api: MapApi
  onLoad: (event: MapLoadEvent) => void
  onCannotDraw: () => void
  onStops: (kind: MapStopsKind) => void
  onStreetLevel: (atStreetLevel: boolean) => void
  onOpenStop: (stop: MapStop) => void
  onView: (view: FollowedView) => void
  onFollow: (follow: FollowState | undefined) => void
  onCandidate: (point: GeoPoint | undefined) => void
  hasRoom: () => boolean
  aim: () => { x: number; y: number } | undefined
}

export interface MapView {
  update: (inputs: MapViewInputs) => void
  backToStart: () => void
  retry: () => void
  remove: () => void
}

const stopsOfTheSession = new Map<string, readonly MapStop[]>()

export function openMapView(options: MapViewOptions): MapView {
  const { container, api, onLoad, onCannotDraw, onStops, onStreetLevel, onOpenStop, onCandidate } = options
  const origin = window.location.origin
  const scheme = window.matchMedia(darkScheme)
  const insets = createInsetsReader(window)
  let inputs = options.inputs
  let map: MapLibreMap | undefined
  let riderLayer: RiderLayer | undefined
  let placeLayer: PlaceLayer | undefined
  let stopLayer: StopLayer | undefined
  let camera: MapCamera | undefined
  let compass: Compass | undefined
  let stops: readonly MapStop[] = []
  let follow: FollowState | undefined

  const obstacle = createStopsObstacle((from, to) => {
    const start = map?.project([from.longitude, from.latitude])
    const end = map?.project([to.longitude, to.latitude])

    return start === undefined || end === undefined ? 0 : Math.hypot(end.x - start.x, end.y - start.y)
  })
  const tiles = createTileWatch({
    onRetry: (failed) => {
      if (options.hasRoom() && map?.getSource(mapSourceId) !== undefined) {
        map.refreshTiles(mapSourceId, failed)
      }
    },
    onIncomplete: (incomplete) => {
      onLoad(incomplete ? MapLoadEvent.Incomplete : MapLoadEvent.Complete)
    },
  })
  const stopsQuery = createMapStopsQuery({
    cache: stopsOfTheSession,
    fetchStops: async (box, signal) => {
      const result = await api.mapStops(box, signal).catch(() => undefined)

      return result?.outcome === ApiOutcome.Ok ? result.value.stops : undefined
    },
    onState: (state: MapStopsState) => {
      stops = state.stops
      onStops(state.kind)
      drawStops()
    },
  })

  function panel() {
    return { width: container.clientWidth, height: container.clientHeight }
  }

  function coveredEdges(): Insets {
    return insetsOver(container.getBoundingClientRect(), window, insets.current())
  }

  function visible() {
    const { width, height } = panel()
    const { top, right, bottom, left } = coveredEdges()

    return { width: width - left - right, height: height - top - bottom }
  }

  function rider(): RiderOrigin | undefined {
    return inputs.origin.kind === MapOriginKind.Rider ? inputs.origin : undefined
  }

  function placePoint() {
    return inputs.origin.kind === MapOriginKind.Place ? inputs.origin.point : undefined
  }

  function drawStops(): void {
    stopLayer?.draw({
      stops,
      hiddenModes: inputs.hiddenModes,
      boardStopIds: inputs.boardStopIds,
      emPixels: inputs.emPixels,
      obstacles: obstacle.now(inputs),
    })
  }

  function tellTheView(): void {
    if (map !== undefined) {
      const { lat, lng } = map.getCenter()
      options.onView({ centre: { latitude: lat, longitude: lng }, zoom: map.getZoom(), follow })
    }
  }

  function become(next: FollowState | undefined): void {
    if (next !== follow) {
      follow = next
      options.onFollow(next)
    }
  }

  function offerTheCandidate(): void {
    if (map === undefined) {
      return
    }

    const spot = options.aim()
    const centre = map.getCenter()
    const aim = spot === undefined ? centre : map.unproject([spot.x, spot.y])
    onCandidate(
      candidateOf({
        aim: { latitude: aim.lat, longitude: aim.lng },
        centre: { latitude: centre.lat, longitude: centre.lng },
        origin: inputs.origin,
        follow,
        metersPerPixel: metersPerPixelAt(map.getZoom(), centre.lat),
      }),
    )
  }

  function offerTheCandidateAtRest(): void {
    if (map?.isMoving() === false) {
      offerTheCandidate()
    }
  }

  function tilesOfTheView(shownMap: MapLibreMap): Pick<TileView, 'area' | 'wants'> {
    const wanted = new Set(
      shownMap
        .coveringTiles({ tileSize: mapTileSizePixels, minzoom: minimumMapTileZoom, maxzoom: maximumMapTileZoom })
        .map(({ canonical }) => tileKeyOf(canonical)),
    )

    return { area: [...wanted].sort().join(' '), wants: (tile) => wanted.has(tileKeyOf(tile)) }
  }

  function settled(): void {
    if (map === undefined) {
      return
    }

    const shownMap = map
    const zoom = shownMap.getZoom()
    const centre = shownMap.getCenter()
    const bounds = shownMap.getBounds()
    const atStreetLevel = showsStopsAt(zoom, centre.lat)
    onStreetLevel(atStreetLevel)
    tellTheView()
    stopsQuery.viewSettled(
      atStreetLevel
        ? stopsBoxOf({
            south: bounds.getSouth(),
            west: bounds.getWest(),
            north: bounds.getNorth(),
            east: bounds.getEast(),
          })
        : undefined,
    )
    tiles.viewSettled({ ...tilesOfTheView(shownMap), tilesPending: () => !shownMap.areTilesLoaded() })
    obstacle.refresh(inputs)
    drawStops()
    riderLayer?.redraw()
    offerTheCandidate()
  }

  function movedByHand(): void {
    become(followAfter(follow, FollowEvent.HandMove))
  }

  function startedToMove(byHand: boolean): void {
    if (byHand) {
      movedByHand()
      stopLayer?.leaveTheStopClosed()
    }

    stopsQuery.viewMoved(byHand)
    onCandidate(undefined)
  }

  function fitTheRoom(): void {
    if (map === undefined) {
      return
    }

    const edges = coveredEdges()

    if (!sameInsets(edges, map.getPadding())) {
      map.setPadding(edges)
    }

    const fix = rider()?.fix
    const drawn = riderLayer?.drawn()

    if (follow === FollowState.Following && fix !== undefined && drawn !== undefined) {
      camera?.centreOnTheMarker(fix, drawn, riderLayer?.restOfTheGlide())
    }
  }

  function followTheRider(): void {
    const origin = rider()
    const position = riderLayer?.show(origin)
    const opening = mapOpeningOf(inputs.origin, panel())

    if (map === undefined || origin === undefined || opening === undefined) {
      return
    }

    if (follow === FollowState.AwaitingFix) {
      map.setMaxZoom(closestZoomOf(opening.centre.latitude))
      become(followAfter(follow, FollowEvent.Position))
      camera?.placeOn(origin.fix, opening.zoom)
    } else if (follow === FollowState.Following && position !== undefined) {
      camera?.follow(origin.fix, position)
    }
  }

  function followTheOrigin(before: MapOrigin): void {
    const wasAPlace = before.kind === MapOriginKind.Place
    const isAPlace = inputs.origin.kind === MapOriginKind.Place

    if (isAPlace && !wasAPlace) {
      become(followAfter(follow, FollowEvent.PlaceTaken))
    } else if (wasAPlace && !isAPlace) {
      become(followAfter(follow, FollowEvent.PlaceLeft))
    }

    placeLayer?.draw(placePoint())
    followTheRider()
  }

  function applyTheme(): void {
    if (map === undefined) {
      return
    }

    const theme = themeNow()
    const arrow = arrowImageOf(theme)

    if (map.hasImage(oneWayArrowImage)) {
      map.removeImage(oneWayArrowImage)
    }

    if (arrow !== undefined) {
      map.addImage(oneWayArrowImage, arrow.image, { pixelRatio: arrow.pixelRatio })
    }

    map.setStyle(mapStyleOf(theme, origin))
  }

  function retry(): void {
    if (options.hasRoom()) {
      tiles.retryNow()
      stopsQuery.retry()
    }
  }

  function onVisibility(): void {
    if (document.visibilityState === 'visible') {
      retry()
    }
  }

  function openAt(view: FollowedView): void {
    let created: MapLibreMap

    try {
      created = new MapLibreMap(
        mapOptionsOf({
          container,
          style: mapStyleOf(themeNow(), origin),
          centre: view.centre,
          zoom: view.zoom,
          closestZoom: closestZoomOf(view.centre.latitude),
          origin,
          accessToken: api.accessToken,
        }),
      )
    } catch {
      onCannotDraw()
      return
    }

    map = created
    created.setPadding(coveredEdges())
    camera = createMapCamera({
      map: created,
      visible,
      reducedMotion: movesWithoutMotion,
      openedOn: view === options.keptView ? undefined : rider()?.fix,
    })
    riderLayer = createRiderLayer(created, panel, movesWithoutMotion)
    placeLayer = createPlaceLayer(created)
    stopLayer = createStopLayer(created, onOpenStop)
    created.getCanvas().tabIndex = -1
    created.touchZoomRotate.disableRotation()
    created.setMissingStyleImageResolver((id) => {
      const arrow = id === oneWayArrowImage ? arrowImageOf(themeNow()) : undefined

      if (arrow !== undefined && !created.hasImage(oneWayArrowImage)) {
        created.addImage(oneWayArrowImage, arrow.image, { pixelRatio: arrow.pixelRatio })
      }
    })
    created.on('load', () => {
      onLoad(MapLoadEvent.Drawn)
    })
    created.on('error', (event) => {
      const tile = tileOfEvent(event)

      if (tile !== undefined) {
        tiles.tileFailed(tile)
      }
    })
    created.on('data', (event) => {
      const tile = tileOfEvent(event)

      if (tile !== undefined) {
        tiles.tileLoaded(tile)
      }
    })
    created.on('webglcontextlost', () => {
      onLoad(MapLoadEvent.ContextLost)
    })
    created.on('webglcontextrestored', () => {
      onLoad(MapLoadEvent.ContextRestored)
    })
    created.on('movestart', ({ originalEvent }) => {
      startedToMove(originalEvent !== undefined)
    })
    created.on('move', ({ originalEvent }) => {
      if (originalEvent !== undefined) {
        movedByHand()
      }
    })
    created.on('moveend', settled)
    created.on('zoom', riderLayer.redraw)
    created.on('resize', fitTheRoom)
    insets.onChange(fitTheRoom)
    created.on('click', ({ point }) => {
      stopLayer?.tapped(point)
    })
    scheme.addEventListener('change', applyTheme)
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', onVisibility)
    compass = createCompass({
      target: window,
      page: document,
      support: compassSupportOf(window),
      screenAngle: () => window.screen.orientation.angle,
      now: () => performance.now(),
      onHeading: riderLayer.turn,
    })
    compass.start()
    become(view.follow)
    placeLayer.draw(placePoint())
    followTheRider()
    settled()
  }

  function openWhenPossible(): void {
    const view = openingViewOf(inputs.origin, options.keptView, panel())

    if (map === undefined && view !== undefined) {
      openAt(view)
    }
  }

  openWhenPossible()

  return {
    update(next) {
      const before = inputs.origin
      inputs = next

      if (map === undefined) {
        openWhenPossible()
        return
      }

      followTheOrigin(before)
      obstacle.refreshIfItDrifted(inputs)
      drawStops()
      offerTheCandidateAtRest()
      tellTheView()
    },
    backToStart() {
      const view = mapOpeningOf(inputs.origin, panel())

      if (map === undefined || view === undefined) {
        return
      }

      const zoom = map.getZoom()
      const showsStops = showsStopsAt(zoom, map.getCenter().lat)
      const returnZoom = keepsTheZoomOnReturn(follow, showsStops) ? zoom : view.zoom
      const accuracyMeters = rider()?.fix.accuracyMeters ?? 0
      stopLayer?.leaveTheStopClosed()
      obstacle.refresh(inputs)
      become(followAfter(follow, FollowEvent.Return))
      camera?.returnTo({ ...view.centre, accuracyMeters }, returnZoom)
    },
    retry,
    remove() {
      tellTheView()
      tiles.stop()
      stopsQuery.stop()
      compass?.stop()
      insets.stop()
      scheme.removeEventListener('change', applyTheme)
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', onVisibility)
      stopLayer?.remove()
      riderLayer?.remove()
      placeLayer?.remove()
      map?.remove()
      map = undefined
    },
  }
}
