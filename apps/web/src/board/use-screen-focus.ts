import { BoardScreenState, never } from '@nearby-departures/core'
import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { returnTargetElement } from '../app/return-target.ts'
import { ArrivalKind, type ReturnTarget } from '../app/use-screen-history.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { FocusMark, focusMarkSelector } from '../ui/dom-marks.ts'

export enum ScreenBody {
  List = 'List',
  Card = 'Card',
}

export enum FocusTarget {
  Title = 'Title',
  List = 'List',
  Heading = 'Heading',
  Opener = 'Opener',
  Origin = 'Origin',
}

export interface ScreenSnapshot {
  state: BoardScreenState
  body: ScreenBody
  title: string
  text: string
  reason: string
  reasonMessage: string
  dataAt: string
  answerNumber: number
}

export interface ScreenCopy {
  arrival: string
  shown: string
  opened?: string
  openedOnCard?: string
  cardOnReturn?: string
  origin?: string
  notice?: string | undefined
}

export interface ScreenChange {
  focusRemoved: boolean
  toggleMessage: string | undefined
  refreshAsked: boolean
}

export interface ScreenFocus {
  target: FocusTarget | undefined
  message: string
  messageBesideTheTitle?: string
}

function updatedNow(): string {
  return announce(t('announce.updatedNow'))
}

function cardMessage(snapshot: ScreenSnapshot): string {
  return announce(snapshot.title)
}

function listChangeMessage(previous: ScreenSnapshot, current: ScreenSnapshot, refreshAsked: boolean): string {
  if (previous.reason !== current.reason) {
    return current.reasonMessage === '' ? updatedNow() : current.reasonMessage
  }

  if (!refreshAsked || previous.answerNumber === current.answerNumber) {
    return ''
  }

  if (current.reasonMessage !== '') {
    return current.reasonMessage
  }

  return previous.dataAt === current.dataAt ? '' : updatedNow()
}

function sameCardMessage(previous: ScreenSnapshot, current: ScreenSnapshot, refreshAsked: boolean): string {
  if (previous.reason !== current.reason) {
    return announce(current.title, current.text)
  }

  if (!refreshAsked || previous.answerNumber === current.answerNumber) {
    return ''
  }

  return previous.dataAt === current.dataAt ? announce(current.title, current.text) : updatedNow()
}

function bodyTargetOf(body: ScreenBody): FocusTarget {
  switch (body) {
    case ScreenBody.List:
      return FocusTarget.List
    case ScreenBody.Card:
      return FocusTarget.Title
    default:
      return never(body)
  }
}

function showsOldData(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.Stale:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return true
    case BoardScreenState.Live:
    case BoardScreenState.NotActivated:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

export function isFreshDataEvent(previous: ScreenSnapshot, current: ScreenSnapshot, refreshAsked: boolean): boolean {
  if (current.body !== ScreenBody.List || current.state !== BoardScreenState.Live) {
    return false
  }

  if (current.answerNumber === previous.answerNumber || current.dataAt === previous.dataAt) {
    return false
  }

  return refreshAsked || showsOldData(previous.state)
}

export function changeFocusOf(
  previous: ScreenSnapshot,
  current: ScreenSnapshot,
  { focusRemoved, toggleMessage, refreshAsked }: ScreenChange,
  copy: ScreenCopy,
): ScreenFocus {
  if (toggleMessage !== undefined) {
    return { target: focusRemoved ? bodyTargetOf(current.body) : undefined, message: toggleMessage }
  }

  switch (current.body) {
    case ScreenBody.Card:
      if (previous.body === ScreenBody.Card && previous.title === current.title) {
        return { target: undefined, message: sameCardMessage(previous, current, refreshAsked) }
      }

      return focusRemoved
        ? { target: FocusTarget.Title, message: '' }
        : { target: undefined, message: cardMessage(current) }
    case ScreenBody.List:
      if (previous.body === ScreenBody.Card) {
        return {
          target: focusRemoved ? FocusTarget.List : undefined,
          message: current.reasonMessage === '' ? copy.shown : current.reasonMessage,
        }
      }

      return {
        target: focusRemoved ? FocusTarget.List : undefined,
        message: listChangeMessage(previous, current, refreshAsked),
      }
    default:
      return never(current.body)
  }
}

export function originFocusOf(current: ScreenSnapshot, origin: string): ScreenFocus {
  return {
    target: FocusTarget.Origin,
    message: current.body === ScreenBody.Card ? announce(origin, current.title) : origin,
    messageBesideTheTitle: origin,
  }
}

export function arrivalFocusOf(
  arrival: ArrivalKind,
  current: ScreenSnapshot,
  copy: ScreenCopy,
  heardReason: string | undefined,
): ScreenFocus {
  switch (arrival) {
    case ArrivalKind.Initial:
      return {
        target: undefined,
        message: current.body === ScreenBody.Card ? cardMessage(current) : current.reasonMessage,
      }
    case ArrivalKind.Opened:
      if (current.body === ScreenBody.Card) {
        return {
          target: FocusTarget.Heading,
          message: copy.openedOnCard === undefined ? cardMessage(current) : announce(copy.openedOnCard, current.title),
        }
      }

      return { target: FocusTarget.Heading, message: copy.opened ?? copy.shown }
    case ArrivalKind.Returned:
      if (current.body === ScreenBody.Card) {
        return { target: FocusTarget.Opener, message: copy.cardOnReturn ?? cardMessage(current) }
      }

      return {
        target: FocusTarget.Opener,
        message:
          heardReason !== undefined && heardReason !== current.reason && current.reasonMessage !== ''
            ? announce(copy.arrival, current.reasonMessage)
            : copy.arrival,
      }
    default:
      return never(arrival)
  }
}

export interface ScreenFocusOptions {
  container: RefObject<HTMLElement>
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
  snapshot: Omit<ScreenSnapshot, 'reasonMessage'>
  reasonMessageAt: (now: number) => string
  copy: ScreenCopy
  boardKey: string
  heardReasons: Map<string, string> | undefined
  toggleMessage: () => string
  toggleSettled: boolean
  onFreshData: () => void
}

export interface ScreenFocusEvents {
  onToggle: () => void
  onLocalChange: (message: () => string) => void
  onRefresh: () => void
  onRetry: () => void
}

const titleSelector = focusMarkSelector(FocusMark.Title)
const listSelector = focusMarkSelector(FocusMark.List)
const headingSelector = focusMarkSelector(FocusMark.Heading)
const placeNameSelector = focusMarkSelector(FocusMark.PlaceName)

function bodySelector(body: ScreenBody): string {
  switch (body) {
    case ScreenBody.List:
      return listSelector
    case ScreenBody.Card:
      return titleSelector
    default:
      return never(body)
  }
}

interface FocusedElement {
  element: HTMLElement | null
  saysTheTitle: boolean
}

function focusedElementOf(
  container: HTMLElement,
  target: FocusTarget,
  returnTo: ReturnTarget | undefined,
  body: ScreenBody,
): FocusedElement {
  switch (target) {
    case FocusTarget.Title:
      return { element: container.querySelector<HTMLElement>(titleSelector), saysTheTitle: false }
    case FocusTarget.List:
      return { element: container.querySelector<HTMLElement>(listSelector), saysTheTitle: false }
    case FocusTarget.Heading: {
      const heading =
        container.querySelector<HTMLElement>(headingSelector) ?? container.querySelector<HTMLElement>(placeNameSelector)

      return heading === null
        ? { element: container.querySelector<HTMLElement>(bodySelector(body)), saysTheTitle: body === ScreenBody.Card }
        : { element: heading, saysTheTitle: false }
    }
    case FocusTarget.Opener:
      return openerOrBody(container, returnTo, body)
    case FocusTarget.Origin: {
      const placeName = container.querySelector<HTMLElement>(placeNameSelector)

      return placeName === null
        ? { element: container.querySelector<HTMLElement>(bodySelector(body)), saysTheTitle: body === ScreenBody.Card }
        : { element: placeName, saysTheTitle: false }
    }
    default:
      return never(target)
  }
}

function openerOrBody(container: HTMLElement, returnTo: ReturnTarget | undefined, body: ScreenBody): FocusedElement {
  const opener = returnTargetElement(container, returnTo)

  if (opener !== null) {
    return { element: opener, saysTheTitle: false }
  }

  return { element: container.querySelector<HTMLElement>(bodySelector(body)), saysTheTitle: body === ScreenBody.Card }
}

function focusLeftWithRemovedContent(lastFocused: Element | undefined): boolean {
  const active = document.activeElement

  return lastFocused !== undefined && !lastFocused.isConnected && (active === null || active === document.body)
}

export function useScreenFocus({
  container,
  arrival,
  returnTo,
  snapshot: shown,
  reasonMessageAt,
  copy,
  boardKey,
  heardReasons,
  toggleMessage,
  toggleSettled,
  onFreshData,
}: ScreenFocusOptions): ScreenFocusEvents {
  const { send } = useAnnouncer()
  const [ownReasons] = useState(() => new Map<string, string>())
  const reasons = heardReasons ?? ownReasons
  const previousRef = useRef<ScreenSnapshot | undefined>(undefined)
  const localMessageRef = useRef<(() => string) | undefined>(undefined)
  const [, setLocalChanges] = useState(0)
  const lastFocusedRef = useRef<Element | undefined>(undefined)
  const toggledAtAnswerRef = useRef<number | undefined>(undefined)
  const refreshAskedRef = useRef(false)
  const awaitingFirstListRef = useRef(arrival === ArrivalKind.Opened)
  const boardKeyRef = useRef(boardKey)
  const saidNoticeRef = useRef('')

  useLayoutEffect(() => {
    function onFocusIn(event: FocusEvent): void {
      if (event.target instanceof Element) {
        lastFocusedRef.current = event.target
      }
    }

    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])

  useLayoutEffect(() => {
    const snapshot: ScreenSnapshot = { ...shown, reasonMessage: reasonMessageAt(Date.now()) }
    const localMessage = localMessageRef.current
    localMessageRef.current = undefined
    const toggled =
      localMessage !== undefined ||
      (toggledAtAnswerRef.current !== undefined &&
        (toggleSettled || snapshot.answerNumber !== toggledAtAnswerRef.current))
    const before = previousRef.current
    const originChanged = before !== undefined && boardKeyRef.current !== boardKey && copy.origin !== undefined
    boardKeyRef.current = boardKey

    if (originChanged) {
      awaitingFirstListRef.current = true
      toggledAtAnswerRef.current = undefined
      refreshAskedRef.current = false
    }

    const shownCopy = awaitingFirstListRef.current ? copy : { ...copy, shown: updatedNow() }
    const focus =
      before === undefined
        ? arrivalFocusOf(arrival, snapshot, shownCopy, reasons.get(boardKey))
        : originChanged
          ? originFocusOf(snapshot, copy.origin ?? '')
          : changeFocusOf(
              before,
              snapshot,
              {
                focusRemoved:
                  focusLeftWithRemovedContent(lastFocusedRef.current) ||
                  (localMessage !== undefined && snapshot.body === ScreenBody.Card),
                toggleMessage: toggled ? (localMessage ?? toggleMessage)() : undefined,
                refreshAsked: refreshAskedRef.current,
              },
              shownCopy,
            )

    if (before !== undefined && !originChanged && isFreshDataEvent(before, snapshot, refreshAskedRef.current)) {
      onFreshData()
    }

    if (before !== undefined && before.answerNumber !== snapshot.answerNumber) {
      refreshAskedRef.current = false
    }

    if (snapshot.body === ScreenBody.List) {
      awaitingFirstListRef.current = false
    }

    previousRef.current = snapshot
    if (toggled && localMessage === undefined) {
      toggledAtAnswerRef.current = undefined
    }

    reasons.set(boardKey, snapshot.reason)

    const focused =
      focus.target === undefined || container.current === null
        ? { element: null, saysTheTitle: false }
        : focusedElementOf(container.current, focus.target, returnTo, snapshot.body)
    focused.element?.focus()

    const notice = copy.notice ?? ''
    const noticeAppeared = notice !== '' && saidNoticeRef.current !== notice
    saidNoticeRef.current = notice

    if (noticeAppeared) {
      send(notice)
    } else {
      send(focused.saysTheTitle ? (focus.messageBesideTheTitle ?? '') : focus.message)
    }
  })

  return {
    onToggle: () => {
      toggledAtAnswerRef.current = previousRef.current?.answerNumber ?? shown.answerNumber
    },
    onLocalChange: (message) => {
      localMessageRef.current = message
      setLocalChanges((changes) => changes + 1)
    },
    onRefresh: () => {
      refreshAskedRef.current = true
    },
    onRetry: () => {
      refreshAskedRef.current = true
      send(announce(t('board.banner.loading')))
    },
  }
}
