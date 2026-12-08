import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTileWatch,
  initialMapLoadState,
  MapLoadEvent,
  MapLoadKind,
  mapLoadKindOf,
  mapLoadStateAfter,
  type TileId,
  tileKeyOf,
} from '../../src/map/map-load-state.ts'

const tile: TileId = { z: 14, x: 8471, y: 5815 }
const other: TileId = { z: 14, x: 8472, y: 5815 }
const farther: TileId = { z: 13, x: 4235, y: 2907 }

function after(...events: MapLoadEvent[]) {
  return events.reduce(mapLoadStateAfter, initialMapLoadState)
}

function watching() {
  const retried: TileId[][] = []
  const incomplete: boolean[] = []
  const watch = createTileWatch({
    onRetry: (tiles) => retried.push(tiles),
    onIncomplete: (shown) => incomplete.push(shown),
  })

  return { retried, incomplete, watch }
}

function viewOf(wanted: readonly TileId[], tilesPending: () => boolean = () => false) {
  const keys = wanted.map(tileKeyOf)

  return { area: keys.join(' '), wants: (asked: TileId) => keys.includes(tileKeyOf(asked)), tilesPending }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the state of the map (T060, design evaluation rules 6 and 48)', () => {
  it('loads, then is drawn', () => {
    expect(mapLoadKindOf(initialMapLoadState)).toBe(MapLoadKind.Loading)
    expect(mapLoadKindOf(after(MapLoadEvent.Drawn))).toBe(MapLoadKind.Drawn)
  })

  it('is incomplete while pieces are missing, whether that is known before or after the first draw', () => {
    expect(mapLoadKindOf(after(MapLoadEvent.Drawn, MapLoadEvent.Incomplete))).toBe(MapLoadKind.Incomplete)
    expect(mapLoadKindOf(after(MapLoadEvent.Incomplete))).toBe(MapLoadKind.Loading)
    expect(mapLoadKindOf(after(MapLoadEvent.Incomplete, MapLoadEvent.Drawn))).toBe(MapLoadKind.Incomplete)
    expect(mapLoadKindOf(after(MapLoadEvent.Drawn, MapLoadEvent.Incomplete, MapLoadEvent.Complete))).toBe(
      MapLoadKind.Drawn,
    )
  })

  it('shows its loading look again while the drawing surface is lost, and comes back as it was', () => {
    const lost = after(MapLoadEvent.Drawn, MapLoadEvent.Incomplete, MapLoadEvent.ContextLost)

    expect(mapLoadKindOf(lost)).toBe(MapLoadKind.Loading)
    expect(mapLoadKindOf(mapLoadStateAfter(lost, MapLoadEvent.ContextRestored))).toBe(MapLoadKind.Incomplete)
  })
})

describe('missing pieces of the map (rule 48)', () => {
  it('asks again for a failed piece 3 s after the first error, silently', () => {
    const { retried, incomplete, watch } = watching()

    watch.tileFailed(tile)
    vi.advanceTimersByTime(2999)
    expect(retried).toEqual([])

    vi.advanceTimersByTime(1)
    expect(retried).toEqual([[tile]])
    expect(incomplete).toEqual([])
  })

  it('says nothing when the first retry brings the piece', () => {
    const { retried, incomplete, watch } = watching()
    watch.tileFailed(tile)
    vi.advanceTimersByTime(3000)

    watch.tileLoaded(tile)
    vi.advanceTimersByTime(120_000)

    expect(retried).toEqual([[tile]])
    expect(incomplete).toEqual([])
  })

  it('shows the chip only when the first retry fails, then asks again 20 s after the first error and every 60 s', () => {
    const { retried, incomplete, watch } = watching()
    watch.tileFailed(tile)
    watch.tileFailed(other)
    vi.advanceTimersByTime(3000)
    expect(retried).toEqual([[tile, other]])

    watch.tileFailed(tile)
    expect(incomplete).toEqual([true])

    vi.advanceTimersByTime(16_999)
    expect(retried).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(retried).toHaveLength(2)

    vi.advanceTimersByTime(59_999)
    expect(retried).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(retried).toHaveLength(3)
    vi.advanceTimersByTime(60_000)
    expect(retried).toHaveLength(4)
    expect(incomplete).toEqual([true])
  })

  it('removes the chip and stops asking once every piece has come', () => {
    const { retried, incomplete, watch } = watching()
    watch.tileFailed(tile)
    vi.advanceTimersByTime(3000)
    watch.tileFailed(tile)

    watch.tileLoaded(tile)
    vi.advanceTimersByTime(300_000)

    expect(incomplete).toEqual([true, false])
    expect(retried).toHaveLength(1)
  })

  it('starts a new incident from 3 s after the pieces came back', () => {
    const { retried, watch } = watching()
    watch.tileFailed(tile)
    vi.advanceTimersByTime(3000)
    watch.tileLoaded(tile)

    watch.tileFailed(other)
    vi.advanceTimersByTime(3000)

    expect(retried).toEqual([[tile], [other]])
  })

  it('asks again at once when the network returns, the app comes back or the rider asks', () => {
    const { retried, watch } = watching()

    watch.retryNow()
    expect(retried).toEqual([])

    watch.tileFailed(tile)
    watch.retryNow()
    expect(retried).toEqual([[tile]])
  })

  it('sets aside a failed piece that left the view: no chip, no retry, and « Réessayer » asks for nothing', () => {
    const { retried, incomplete, watch } = watching()
    watch.viewSettled(viewOf([tile, other]))
    watch.tileFailed(tile)
    vi.advanceTimersByTime(3000)
    watch.tileFailed(tile)
    expect(incomplete).toEqual([true])

    watch.viewSettled(viewOf([other]))
    expect(incomplete).toEqual([true, false])

    watch.retryNow()
    vi.advanceTimersByTime(600_000)
    expect(retried).toEqual([[tile]])
    expect(incomplete).toEqual([true, false])
  })

  it('takes a set-aside piece back when the view wants it again, as a new incident from 3 s', () => {
    const { retried, incomplete, watch } = watching()
    watch.viewSettled(viewOf([tile]))
    watch.tileFailed(tile)
    vi.advanceTimersByTime(3000)
    watch.tileFailed(tile)
    watch.viewSettled(viewOf([other]))

    watch.viewSettled(viewOf([tile, other]))
    expect(incomplete).toEqual([true, false])
    vi.advanceTimersByTime(2999)
    expect(retried).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(retried).toEqual([[tile], [tile]])

    watch.tileFailed(tile)
    expect(incomplete).toEqual([true, false, true])
  })

  it('keeps a piece of another zoom aside too, and asks again only for the pieces the view wants', () => {
    const { retried, incomplete, watch } = watching()
    watch.viewSettled(viewOf([tile, other]))
    watch.tileFailed(tile)
    watch.tileFailed(farther)
    vi.advanceTimersByTime(3000)
    watch.tileFailed(farther)
    expect(incomplete).toEqual([])

    watch.tileFailed(tile)
    expect(incomplete).toEqual([true])
    watch.retryNow()
    expect(retried.at(-1)).toEqual([tile])
  })

  it('says nothing and asks for nothing when a piece fails outside the view', () => {
    const { retried, incomplete, watch } = watching()
    watch.viewSettled(viewOf([tile]))

    watch.tileFailed(other)
    vi.advanceTimersByTime(600_000)

    expect(retried).toEqual([])
    expect(incomplete).toEqual([])
  })

  it('counts a piece still awaited 10 s after the view settled as missing for the chip', () => {
    const { incomplete, watch } = watching()
    let pending = true

    watch.viewSettled(viewOf([tile], () => pending))
    vi.advanceTimersByTime(9999)
    expect(incomplete).toEqual([])
    vi.advanceTimersByTime(1)
    expect(incomplete).toEqual([true])

    pending = false
    watch.viewSettled(viewOf([tile], () => pending))
    expect(incomplete).toEqual([true, false])
  })

  it('removes the chip as soon as the awaited pieces came, without waiting for the map to move', () => {
    const { incomplete, watch } = watching()
    let pending = true
    watch.viewSettled(viewOf([tile, other], () => pending))
    vi.advanceTimersByTime(10_000)
    expect(incomplete).toEqual([true])

    watch.tileLoaded(tile)
    expect(incomplete).toEqual([true])

    pending = false
    watch.tileLoaded(other)
    expect(incomplete).toEqual([true, false])
  })

  it('stops counting an awaited piece once it has failed: its retries decide the chip from there', () => {
    const { incomplete, watch } = watching()
    let pending = true
    watch.viewSettled(viewOf([tile], () => pending))
    vi.advanceTimersByTime(10_000)

    pending = false
    watch.tileFailed(tile)

    expect(incomplete).toEqual([true, false])
  })

  it('counts the 10 s from the first stop in an area, though the map that follows the rider settles again and again', () => {
    const { incomplete, watch } = watching()

    for (let second = 0; second < 10; second += 1) {
      watch.viewSettled(viewOf([tile], () => true))
      vi.advanceTimersByTime(999)
    }

    expect(incomplete).toEqual([])
    vi.advanceTimersByTime(10)
    expect(incomplete).toEqual([true])
  })

  it('counts them again when the view wants other pieces', () => {
    const { incomplete, watch } = watching()
    watch.viewSettled(viewOf([tile], () => true))
    vi.advanceTimersByTime(9000)
    watch.viewSettled(viewOf([tile, other], () => true))
    vi.advanceTimersByTime(9999)
    expect(incomplete).toEqual([])
    vi.advanceTimersByTime(1)
    expect(incomplete).toEqual([true])
  })

  it('counts them again in the same area once the first 10 s have passed', () => {
    const { incomplete, watch } = watching()
    let pending = false
    watch.viewSettled(viewOf([tile], () => pending))
    vi.advanceTimersByTime(10_000)
    expect(incomplete).toEqual([])

    pending = true
    watch.viewSettled(viewOf([tile], () => pending))
    vi.advanceTimersByTime(10_000)
    expect(incomplete).toEqual([true])
  })

  it('does not count a view whose pieces all came within the 10 s', () => {
    const { incomplete, watch } = watching()

    watch.viewSettled(viewOf([tile]))
    vi.advanceTimersByTime(60_000)

    expect(incomplete).toEqual([])
  })

  it('asks for nothing more once stopped, even when a failure arrives late', () => {
    const { retried, incomplete, watch } = watching()
    watch.tileFailed(tile)
    watch.viewSettled(viewOf([tile], () => true))

    watch.stop()
    watch.tileFailed(tile)
    watch.tileFailed(other)
    watch.viewSettled(viewOf([tile, other], () => true))
    watch.retryNow()
    vi.advanceTimersByTime(300_000)

    expect(retried).toEqual([])
    expect(incomplete).toEqual([])
  })
})
