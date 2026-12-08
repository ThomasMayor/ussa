import {
  earthRadiusMeters,
  type GeoPoint,
  isHiddenMode,
  isServedOnlyByHiddenModes,
  type KnownTransportMode,
  type MapStop,
  distanceMeters,
  radiansOf,
  TransportMode,
} from '@nearby-departures/core'
import {
  MapMarkerKind,
  mapMarkerNameOf,
  type PixelOffset,
  type PlatformMarker,
  squarePixelsOf,
  type StopIconMarker,
  type StopMarker,
} from './marker-kinds.ts'

function markerNameOf(marker: StopMarker): string {
  const name = `${mapMarkerNameOf(marker.kind)} ${marker.stopId}`

  return marker.kind === MapMarkerKind.Platform ? `${name} ${marker.designation}` : name
}

export function markerKeysOf(markers: readonly StopMarker[]): string[] {
  const seen = new Map<string, number>()

  return markers.map((marker) => {
    const name = markerNameOf(marker)
    const before = seen.get(name) ?? 0
    seen.set(name, before + 1)

    return `${name} ${String(before)}`
  })
}

export interface MarkerView {
  metersPerPixel: number
  emPixels: number
  closest: boolean
  centre: GeoPoint
  boardStopIds: readonly string[]
  stackedStopIds: ReadonlySet<string>
}

export interface MarkerObstacle {
  point: GeoPoint
  radiusPixels: number
  offsetPixels?: PixelOffset
}

export interface PlacedMarker<Marker> {
  marker: Marker
  x: number
  y: number
  widthPixels: number
  heightPixels: number
}

export const maximumMapMarkers = 500
export const minimumMarkerTargetPixels = 48

const widerPerCharacterEms = 0.45
const longestDesignation = 3
const gapPixels = 1.5
const relaxingPasses = 14
const overlapTolerancePixels = 0.01
const returnMargin = 0.9
const iconModes: readonly KnownTransportMode[] = [
  TransportMode.Train,
  TransportMode.Tram,
  TransportMode.Boat,
  TransportMode.CableTransport,
  TransportMode.Bus,
]

interface Square {
  designation: string
  point: GeoPoint
  fromX: number
  fromY: number
  x: number
  y: number
  width: number
  height: number
  fixed: boolean
}

export function stopIconModeOf(
  stop: Pick<MapStop, 'modes'>,
  hiddenModes: readonly KnownTransportMode[],
): KnownTransportMode | undefined {
  return iconModes.find((mode) => stop.modes.includes(mode) && !isHiddenMode(mode, hiddenModes))
}

function pixelsFrom(origin: GeoPoint, point: GeoPoint, metersPerPixel: number): PixelOffset {
  const metersPerDegree = radiansOf(earthRadiusMeters)

  return {
    x: ((point.longitude - origin.longitude) * Math.cos(radiansOf(origin.latitude)) * metersPerDegree) / metersPerPixel,
    y: (-(point.latitude - origin.latitude) * metersPerDegree) / metersPerPixel,
  }
}

function overlapOf(first: Square, second: Square): PixelOffset {
  return {
    x: (first.width + second.width) / 2 + gapPixels - Math.abs(second.x - first.x),
    y: (first.height + second.height) / 2 + gapPixels - Math.abs(second.y - first.y),
  }
}

function pushedApart(first: Square, second: Square): void {
  const overlap = overlapOf(first, second)

  if (overlap.x <= 0 || overlap.y <= 0) {
    return
  }

  const firstShare = first.fixed ? 0 : second.fixed ? 1 : 0.5
  const secondShare = second.fixed ? 0 : 1 - firstShare

  if (overlap.x < overlap.y) {
    const direction = second.x < first.x ? -1 : 1
    first.x -= overlap.x * firstShare * direction
    second.x += overlap.x * secondShare * direction
  } else {
    const direction = second.y < first.y ? -1 : 1
    first.y -= overlap.y * firstShare * direction
    second.y += overlap.y * secondShare * direction
  }
}

function relaxed(squares: readonly Square[], obstacles: readonly Square[]): Square[] {
  const moved = squares.map((square) => ({ ...square }))
  const all = [...moved, ...obstacles]

  for (let pass = 0; pass < relaxingPasses; pass += 1) {
    for (const [at, first] of all.entries()) {
      for (const second of all.slice(at + 1)) {
        if (!first.fixed || !second.fixed) {
          pushedApart(first, second)
        }
      }
    }
  }

  return moved
}

function displacementOf(square: Square): number {
  return Math.hypot(square.x - square.fromX, square.y - square.fromY)
}

function keepsOrder(first: Square, second: Square): boolean {
  return (
    (second.fromX - first.fromX) * (second.x - first.x) >= 0 && (second.fromY - first.fromY) * (second.y - first.y) >= 0
  )
}

function fits(moved: readonly Square[], obstacles: readonly Square[], limitPixels: number): boolean {
  const apart = moved.every((first, at) =>
    [...moved.slice(at + 1), ...obstacles].every((second) => {
      const overlap = overlapOf(first, second)

      return overlap.x <= overlapTolerancePixels || overlap.y <= overlapTolerancePixels
    }),
  )
  const near = moved.every((square) => displacementOf(square) <= limitPixels + overlapTolerancePixels)
  const ordered = moved.every((first, at) => moved.slice(at + 1).every((second) => keepsOrder(first, second)))

  return apart && near && ordered
}

function heldNear(square: Square, limitPixels: number): PixelOffset {
  const moved = displacementOf(square)
  const share = moved > limitPixels ? limitPixels / moved : 1

  return { x: (square.x - square.fromX) * share, y: (square.y - square.fromY) * share }
}

function squaresOf(stop: MapStop, view: MarkerView): Square[] {
  const side = squarePixelsOf(view.emPixels)

  return stop.platforms.map((platform) => {
    const { x, y } = pixelsFrom(stop, platform, view.metersPerPixel)

    return {
      designation: platform.designation,
      point: { latitude: platform.latitude, longitude: platform.longitude },
      fromX: x,
      fromY: y,
      x,
      y,
      width: side + (platform.designation.length - 1) * widerPerCharacterEms * view.emPixels,
      height: side,
      fixed: false,
    }
  })
}

function obstaclesAround(stop: MapStop, view: MarkerView, obstacles: readonly MarkerObstacle[]): Square[] {
  return obstacles.map(({ point, radiusPixels, offsetPixels = { x: 0, y: 0 } }) => {
    const from = pixelsFrom(stop, point, view.metersPerPixel)
    const x = from.x + offsetPixels.x
    const y = from.y + offsetPixels.y

    return {
      designation: '',
      point,
      fromX: x,
      fromY: y,
      x,
      y,
      width: 2 * radiusPixels,
      height: 2 * radiusPixels,
      fixed: true,
    }
  })
}

function lettersOf(
  stop: MapStop,
  view: MarkerView,
  obstacles: readonly MarkerObstacle[],
  onBoard: boolean,
): PlatformMarker[] | undefined {
  const squares = squaresOf(stop, view)
  const fixed = obstaclesAround(stop, view, obstacles)
  const halfSquare = squarePixelsOf(view.emPixels) / 2
  const limit = view.stackedStopIds.has(stop.id) ? halfSquare * returnMargin : halfSquare
  const amongThemselves = relaxed(squares, [])
  const moved = relaxed(squares, fixed)
  const shown = view.closest || (fits(amongThemselves, [], limit) && fits(moved, fixed, limit))

  if (!shown) {
    return undefined
  }

  return (view.closest ? amongThemselves : moved).map((square) => ({
    kind: MapMarkerKind.Platform,
    stopId: stop.id,
    designation: square.designation,
    point: square.point,
    offset: heldNear(square, halfSquare),
    widthPixels: square.width,
    onBoard,
  }))
}

function iconOf(
  stop: MapStop,
  kind: MapMarkerKind.Stop | MapMarkerKind.StackedStop,
  hiddenModes: readonly KnownTransportMode[],
  onBoard: boolean,
): StopIconMarker {
  return {
    kind,
    stopId: stop.id,
    mode: stopIconModeOf(stop, hiddenModes),
    point: { latitude: stop.latitude, longitude: stop.longitude },
    onBoard,
  }
}

function hasDrawablePlatforms(stop: MapStop): boolean {
  return (
    stop.platforms.length > 0 && stop.platforms.every(({ designation }) => designation.length <= longestDesignation)
  )
}

export function mapMarkersOf(
  stops: readonly MapStop[],
  hiddenModes: readonly KnownTransportMode[],
  view: MarkerView,
  obstacles: readonly MarkerObstacle[],
): StopMarker[] {
  const drawn = stops
    .filter((stop) => !isServedOnlyByHiddenModes(stop, hiddenModes))
    .map((stop) => ({ stop, onBoard: view.boardStopIds.includes(stop.id), away: distanceMeters(view.centre, stop) }))
    .toSorted((first, second) => Number(second.onBoard) - Number(first.onBoard) || first.away - second.away)
  const byStop: StopMarker[][] = []
  let count = 0

  for (const [at, { stop, onBoard }] of drawn.entries()) {
    const stopsAfter = drawn.length - at - 1
    const lettered = hasDrawablePlatforms(stop)
    const letters = lettered ? lettersOf(stop, view, obstacles, onBoard) : undefined
    const kind = lettered ? MapMarkerKind.StackedStop : MapMarkerKind.Stop
    const markers =
      letters !== undefined && count + letters.length + stopsAfter <= maximumMapMarkers
        ? letters
        : [iconOf(stop, kind, hiddenModes, onBoard)]

    count += markers.length
    byStop.push(markers)
  }

  return byStop.toReversed().flat()
}

export function markerAt<Marker>(point: PixelOffset, placed: readonly PlacedMarker<Marker>[]): Marker | undefined {
  let nearest: { marker: Marker; distance: number } | undefined

  for (const { marker, x, y, widthPixels, heightPixels } of placed) {
    const reachX = Math.max(minimumMarkerTargetPixels, widthPixels) / 2
    const reachY = Math.max(minimumMarkerTargetPixels, heightPixels) / 2
    const distance = Math.hypot(point.x - x, point.y - y)

    if (Math.abs(point.x - x) > reachX || Math.abs(point.y - y) > reachY) {
      continue
    }

    if (nearest === undefined || distance <= nearest.distance) {
      nearest = { marker, distance }
    }
  }

  return nearest?.marker
}
