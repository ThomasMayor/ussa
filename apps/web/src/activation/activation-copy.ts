import { ActivationTextOutcome, never, type RefusedActivationText } from '@nearby-departures/core'
import { type OpenedLink, OpenedLinkKind } from '../app/activation.ts'
import { t } from '../i18n/t.ts'
import { type NoteContent, NoteLook } from './activation-note.tsx'
import { type ReplaceProgress, ReplaceRefusal, ReplaceState } from './replace-activation.ts'
import { CameraRefusal, ScanEnd, type ScanFailure } from './scan-outcome.ts'

function sentences(...parts: readonly string[]): string {
  return parts.join(' ')
}

function keptSentence(): string {
  return t('replace.kept', { app: t('app.name') })
}

export function textRefusalOf(text: string, { outcome }: RefusedActivationText): string {
  if (text.trim() === '') {
    return t('activation.refusal.empty')
  }

  switch (outcome) {
    case ActivationTextOutcome.OtherSite:
      return t('activation.refusal.otherSite')
    case ActivationTextOutcome.NotHttps:
      return t('activation.refusal.notHttps')
    case ActivationTextOutcome.SeveralLinks:
      return t('activation.refusal.severalLinks')
    case ActivationTextOutcome.NoToken:
      return t('activation.refusal.noToken')
    case ActivationTextOutcome.NotAToken:
      return t('activation.refusal.notAToken')
    default:
      return never(outcome)
  }
}

function cameraRefusalNoteOf(refusal: CameraRefusal): NoteContent {
  switch (refusal) {
    case CameraRefusal.Denied:
      return {
        look: NoteLook.NotAccepted,
        title: t('activation.camera.denied.title'),
        text: t('activation.camera.denied.text', { scan: t('activation.scan') }),
      }
    case CameraRefusal.Absent:
      return {
        look: NoteLook.NotAccepted,
        title: t('activation.camera.absent.title'),
        text: t('activation.camera.absent.text'),
      }
    case CameraRefusal.Unavailable:
      return {
        look: NoteLook.NotAccepted,
        title: t('activation.camera.unavailable.title'),
        text: t('activation.camera.unavailable.text'),
      }
    default:
      return never(refusal)
  }
}

export function scanFailureNoteOf(failure: ScanFailure): NoteContent {
  switch (failure.end) {
    case ScanEnd.CameraRefused:
      return cameraRefusalNoteOf(failure.refusal)
    case ScanEnd.NotLoaded:
      return {
        look: NoteLook.NotAccepted,
        title: t('activation.scan.notLoaded.title'),
        text: t('activation.scan.notLoaded.text'),
      }
    default:
      return never(failure)
  }
}

export function keptAfter(refusal: string): string {
  return sentences(refusal, keptSentence())
}

function replaceRefusalTextOf(refusal: ReplaceRefusal): string {
  switch (refusal) {
    case ReplaceRefusal.Refused:
      return keptAfter(t('replace.refusal.refused'))
    case ReplaceRefusal.Unreachable:
      return keptAfter(t('replace.refusal.unreachable'))
    case ReplaceRefusal.NotKept:
      return keptAfter(t('replace.refusal.notKept'))
    default:
      return never(refusal)
  }
}

export function replaceNoteOf(progress: ReplaceProgress): NoteContent | undefined {
  switch (progress.state) {
    case ReplaceState.Editing:
      return progress.refusal === undefined
        ? undefined
        : { look: NoteLook.Failed, text: replaceRefusalTextOf(progress.refusal) }
    case ReplaceState.Checking:
      return { look: NoteLook.Checking, text: t('replace.checking') }
    case ReplaceState.Replaced:
      return { look: NoteLook.Done, text: t('replace.done') }
    case ReplaceState.Cancelled:
      return { look: NoteLook.Cancelled, text: keptAfter(t('replace.refusal.cancelled')) }
    default:
      return never(progress)
  }
}

function openedLinkRefusalTextOf(refusal: ReplaceRefusal): string {
  switch (refusal) {
    case ReplaceRefusal.Refused:
      return keptAfter(t('openedLink.refused'))
    case ReplaceRefusal.Unreachable:
      return sentences(t('openedLink.unchecked'), keptSentence(), t('openedLink.again'))
    case ReplaceRefusal.NotKept:
      return keptAfter(t('replace.refusal.notKept'))
    default:
      return never(refusal)
  }
}

function checkedLinkNoteOf(progress: ReplaceProgress): NoteContent | undefined {
  switch (progress.state) {
    case ReplaceState.Editing:
      return progress.refusal === undefined
        ? { look: NoteLook.Checking, text: t('openedLink.checking') }
        : { look: NoteLook.Failed, text: openedLinkRefusalTextOf(progress.refusal) }
    case ReplaceState.Checking:
      return { look: NoteLook.Checking, text: t('openedLink.checking') }
    case ReplaceState.Replaced:
      return { look: NoteLook.Done, text: t('replace.done') }
    case ReplaceState.Cancelled:
      return undefined
    default:
      return never(progress)
  }
}

export function openedLinkNoteOf(openedLink: OpenedLink, progress: ReplaceProgress): NoteContent | undefined {
  switch (openedLink.kind) {
    case OpenedLinkKind.Malformed:
      return { look: NoteLook.NotAccepted, text: keptAfter(t('openedLink.malformed')) }
    case OpenedLinkKind.ToCheck:
      return checkedLinkNoteOf(progress)
    default:
      return never(openedLink)
  }
}
