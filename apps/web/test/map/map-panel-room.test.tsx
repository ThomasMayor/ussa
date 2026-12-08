import { act, cleanup, render } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Layout } from '../../src/layout/layout.ts'
import { type MapOrigin, MapOriginKind } from '../../src/map/map-origin.ts'
import { MapPanel, MapPanelPhase } from '../../src/map/map-panel.tsx'
import type { MapRoom } from '../../src/map/map-room.ts'
import { belAir, pointAt } from '../support/map.ts'
import { type FakeMap, fakeMap, panel } from '../support/map-panel.tsx'

const stacked: MapRoom = { layout: Layout.Stacked, width: 412, height: 336 }
const beside: MapRoom = { layout: Layout.SideBySide, width: 915, height: 412 }
const noRoom: MapRoom = { layout: Layout.Stacked, width: 412, height: undefined }

function riderAt(eastMeters: number): MapOrigin {
  const observedAt = 1000 + eastMeters

  return { kind: MapOriginKind.Rider, fix: { ...pointAt(belAir, eastMeters, 0), accuracyMeters: 12, observedAt } }
}

function panelWith(map: FakeMap, room: MapRoom, origin = riderAt(0)) {
  return (
    <MapPanel
      chrome={map.chrome}
      phase={MapPanelPhase.Shown}
      ready
      origin={origin}
      hiddenModes={[]}
      boardStopIds={[]}
      offline={false}
      room={room}
    />
  )
}

async function settled(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(412)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(336)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the map when its room runs short (006 T077, FR-039, design evaluation rule 15)', () => {
  it('is neither loaded nor drawn until it has had room', async () => {
    const map = fakeMap()
    const rendered = render(panelWith(map, noRoom))
    await settled()
    expect(panel()).toBeNull()
    expect(map.loads).not.toHaveBeenCalled()

    rendered.rerender(panelWith(map, stacked))
    await settled()
    expect(map.opened).toHaveLength(1)
  })

  it('is hidden with the size it had, and is the same map when the room comes back', async () => {
    const map = fakeMap()
    const rendered = render(panelWith(map, stacked))
    await settled()

    rendered.rerender(panelWith(map, noRoom))
    await settled()
    expect(panel()?.className).toBe('map-panel map-panel-without-room')
    expect(panel()?.style).toMatchObject({ width: '412px', height: '336px' })
    expect(map.opened[0]?.hasRoom()).toBe(false)

    rendered.rerender(panelWith(map, beside))
    await settled()
    expect(panel()?.className).toBe('map-panel')
    expect(map.opened).toHaveLength(1)
    expect(map.views[0]?.remove).not.toHaveBeenCalled()
    expect(map.opened[0]?.hasRoom()).toBe(true)
  })

  it('is told nothing while it has no room, then the latest position once', async () => {
    const map = fakeMap()
    const rendered = render(panelWith(map, stacked))
    await settled()
    rendered.rerender(panelWith(map, noRoom, riderAt(20)))
    rendered.rerender(panelWith(map, noRoom, riderAt(60)))
    await settled()
    expect(map.views[0]?.update).not.toHaveBeenCalled()

    rendered.rerender(panelWith(map, stacked, riderAt(60)))
    await settled()
    expect(map.views[0]?.update).toHaveBeenCalledTimes(1)
    expect(map.views[0]?.update.mock.calls[0]?.[0].origin).toEqual(riderAt(60))
  })

  it('asks again for what is missing once the room is back, and only then', async () => {
    const map = fakeMap()
    const rendered = render(panelWith(map, stacked))
    await settled()
    expect(map.views[0]?.retry).not.toHaveBeenCalled()

    rendered.rerender(panelWith(map, noRoom))
    await settled()
    expect(map.views[0]?.retry).not.toHaveBeenCalled()

    rendered.rerender(panelWith(map, beside))
    await settled()
    expect(map.views[0]?.retry).toHaveBeenCalledTimes(1)

    rendered.rerender(panelWith(map, stacked))
    await settled()
    expect(map.views[0]?.retry).toHaveBeenCalledTimes(1)
  })

  it('takes its height from the room above the list, and from the screen beside it', async () => {
    const map = fakeMap()
    const rendered = render(panelWith(map, stacked))
    await settled()
    expect(panel()?.style.height).toBe('336px')

    rendered.rerender(panelWith(map, beside))
    await settled()
    expect(panel()?.style.height).toBe('')
  })
})
