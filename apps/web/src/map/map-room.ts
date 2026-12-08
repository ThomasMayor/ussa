import { never } from '@nearby-departures/core'
import type { RefObject } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Layout, layoutOf } from '../layout/layout.ts'
import { ComponentMark, componentMarkSelector } from '../ui/dom-marks.ts'

export interface MapRoomMeasure {
  boardHeight: number
  fixedHeight: number
  leadHeight: number
}

export const mapPanelShare = 0.4
export const minimumMapPanelEms = 6
export const returningMapPanelEms = 7

const defaultEmPixels = 16

export function mapPanelHeightOf(
  { boardHeight, fixedHeight, leadHeight }: MapRoomMeasure,
  emPixels: number,
  drawn: boolean,
): number | undefined {
  if (boardHeight === 0) {
    return 0
  }

  const height = Math.min(mapPanelShare * boardHeight, boardHeight - fixedHeight - leadHeight)
  const smallest = (drawn ? minimumMapPanelEms : returningMapPanelEms) * emPixels

  return height >= smallest ? height : undefined
}

export function rootEmPixels(): number {
  const pixels = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)

  return Number.isFinite(pixels) && pixels > 0 ? pixels : defaultEmPixels
}

function controlRoomOf(board: HTMLElement): number {
  const control = board.querySelector(componentMarkSelector(ComponentMark.MapControl))

  return control === null ? 0 : board.getBoundingClientRect().bottom - control.getBoundingClientRect().top
}

function measureOf(board: HTMLElement): MapRoomMeasure {
  const body = board.querySelector(componentMarkSelector(ComponentMark.BoardBody))
  const lead = board.querySelector(componentMarkSelector(ComponentMark.BoardLead))
  const apart = [ComponentMark.BoardBody, ComponentMark.MapPanel, ComponentMark.MapControl].map(componentMarkSelector)
  const fixedHeight = [...board.children]
    .filter((child) => !apart.some((selector) => child.matches(selector)))
    .reduce((sum, child) => sum + child.getBoundingClientRect().height, 0)

  return {
    boardHeight: board.clientHeight,
    fixedHeight: fixedHeight + controlRoomOf(board),
    leadHeight:
      body === null || lead === null
        ? 0
        : lead.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop,
  }
}

export interface MapRoom {
  layout: Layout
  width: number
  height: number | undefined
}

export function sameRoom(first: MapRoom, second: MapRoom): boolean {
  if (first.layout !== second.layout || first.width !== second.width) {
    return false
  }

  return (
    first.height === second.height ||
    (first.height !== undefined && second.height !== undefined && Math.abs(first.height - second.height) < 0.5)
  )
}

function roomIn(board: HTMLElement, before: MapRoom): MapRoom {
  const emPixels = rootEmPixels()
  const { clientWidth: width, clientHeight: boardHeight } = board
  const layout = layoutOf({ width, height: boardHeight }, emPixels)

  switch (layout) {
    case Layout.SideBySide:
      return { layout, width, height: boardHeight }
    case Layout.Stacked:
      return { layout, width, height: mapPanelHeightOf(measureOf(board), emPixels, before.height !== undefined) }
    default:
      return never(layout)
  }
}

export function useMapRoom(boardRef: RefObject<HTMLElement | null>, wanted: boolean, layoutKey: string): MapRoom {
  const [room, setRoom] = useState<MapRoom>({ layout: Layout.Stacked, width: 0, height: 0 })
  const [resizes, setResizes] = useState(0)
  const watchedRef = useRef<{ observer: ResizeObserver; elements: Element[] } | undefined>(undefined)

  useLayoutEffect(() => {
    const board = boardRef.current

    if (!wanted || board === null) {
      return
    }

    setRoom((current) => {
      const measured = roomIn(board, current)

      return sameRoom(current, measured) ? current : measured
    })

    if (typeof ResizeObserver !== 'function') {
      return
    }

    watchedRef.current ??= {
      observer: new ResizeObserver(() => {
        setResizes((count) => count + 1)
      }),
      elements: [],
    }
    const lead = board.querySelector(componentMarkSelector(ComponentMark.BoardLead))
    const elements = lead === null ? [board] : [board, lead]
    const { observer, elements: before } = watchedRef.current

    if (elements.length !== before.length || elements.some((each, at) => each !== before[at])) {
      observer.disconnect()
      for (const each of elements) {
        observer.observe(each)
      }

      watchedRef.current.elements = elements
    }
  }, [boardRef, wanted, layoutKey, resizes])

  useLayoutEffect(
    () => () => {
      watchedRef.current?.observer.disconnect()
      watchedRef.current = undefined
    },
    [wanted],
  )

  return room
}

export const listSettleMilliseconds = 300

export interface ListLayout {
  mapShown: boolean
  panelMoving: boolean
  panelHeight: number | undefined
}

const notMeasuredYet = 0

export function listMoved(before: ListLayout, after: ListLayout): boolean {
  const resized = before.panelHeight !== after.panelHeight && before.panelHeight !== notMeasuredYet

  return before.mapShown !== after.mapShown || before.panelMoving !== after.panelMoving || resized
}

export function useTapsHeldAfterMove({ mapShown, panelMoving, panelHeight }: ListLayout): (event: MouseEvent) => void {
  const movedAtRef = useRef<number | undefined>(undefined)
  const layoutRef = useRef<ListLayout>({ mapShown, panelMoving, panelHeight })

  useEffect(() => {
    const layout = { mapShown, panelMoving, panelHeight }

    if (listMoved(layoutRef.current, layout)) {
      movedAtRef.current = performance.now()
    }

    layoutRef.current = layout
  }, [mapShown, panelMoving, panelHeight])

  return (event) => {
    const movedAt = movedAtRef.current
    const justMoved = movedAt !== undefined && performance.now() - movedAt < listSettleMilliseconds
    const onTheList =
      event.target instanceof Element && event.target.closest(componentMarkSelector(ComponentMark.BoardBody)) !== null

    if (justMoved && onTheList) {
      event.stopPropagation()
      event.preventDefault()
    }
  }
}

export function holdTapsFor(milliseconds: number, within?: Element | null): void {
  const until = performance.now() + milliseconds
  const hold = (event: MouseEvent) => {
    const concerned =
      within === undefined || within === null || (event.target instanceof Node && within.contains(event.target))

    if (concerned && performance.now() < until) {
      event.stopPropagation()
      event.preventDefault()
    }
  }

  document.addEventListener('click', hold, { capture: true })
  setTimeout(() => {
    document.removeEventListener('click', hold, { capture: true })
  }, milliseconds)
}
