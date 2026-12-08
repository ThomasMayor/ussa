import {
  firstVisibleCharacters,
  maximumPlaceNameLength,
  type SavedPlace,
  visibleLengthOf,
} from '@nearby-departures/core'
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { announce } from '../i18n/announce.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'

export interface RenamePlaceFormProps {
  place: SavedPlace
  onSubmit: (typed: string) => void
  onCancel: () => void
}

function isOneInsertionInto(previous: string, typed: string): boolean {
  let before = 0

  while (before < previous.length && previous[before] === typed[before]) {
    before += 1
  }

  let after = 0

  while (after < previous.length - before && previous.at(-1 - after) === typed.at(-1 - after)) {
    after += 1
  }

  return before + after === previous.length
}

export function typedPlaceNameOf(typed: string, previous: string, defaultName: string): string {
  const length = visibleLengthOf(typed)
  const previousLength = visibleLengthOf(previous)

  if (typed === defaultName || length <= maximumPlaceNameLength || length < previousLength) {
    return typed
  }

  return previousLength >= maximumPlaceNameLength && isOneInsertionInto(previous, typed)
    ? previous
    : firstVisibleCharacters(typed, maximumPlaceNameLength)
}

export function isTooLongToSave(typed: string, defaultName: string): boolean {
  const name = typed.trim()

  return name !== defaultName && visibleLengthOf(name) > maximumPlaceNameLength
}

function spokenCountOf(length: number): string {
  const counted = { n: numberText(length), max: numberText(maximumPlaceNameLength) }

  return length <= 1
    ? t('favourites.rename.countSpoken.one', counted)
    : t('favourites.rename.countSpoken.many', counted)
}

export function RenamePlaceForm({ place, onSubmit, onCancel }: RenamePlaceFormProps) {
  const fieldId = useId()
  const hintId = useId()
  const countId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const fieldRef = useRef<HTMLInputElement>(null)
  const saidTheLimitRef = useRef(visibleLengthOf(place.name) >= maximumPlaceNameLength)
  const [typed, setTyped] = useState(place.name)
  const { send } = useAnnouncer()
  const length = visibleLengthOf(typed)
  const count = numberText(length)
  const tooLong = isTooLongToSave(typed, place.defaultName)
  const maximum = numberText(maximumPlaceNameLength)

  useLayoutEffect(() => {
    const shown = formRef.current
    const keepInView = () => {
      shown?.scrollIntoView({ block: 'nearest' })
    }

    fieldRef.current?.focus()
    fieldRef.current?.select()
    keepInView()
    window.visualViewport?.addEventListener('resize', keepInView)

    return () => {
      window.visualViewport?.removeEventListener('resize', keepInView)
    }
  }, [])

  return (
    <form
      className="rename-place"
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault()

        if (!tooLong) {
          onSubmit(typed)
        }
      }}
    >
      <label className="rename-place-label" htmlFor={fieldId}>
        {t('favourites.rename.field')}
      </label>
      <input
        className="rename-place-field"
        id={fieldId}
        ref={fieldRef}
        type="text"
        enterKeyHint="done"
        autoComplete="off"
        aria-describedby={`${hintId} ${countId}`}
        value={typed}
        onInput={(event) => {
          const field = event.currentTarget
          const next = typedPlaceNameOf(field.value, typed, place.defaultName)

          if (next !== field.value) {
            const caret = Math.max(0, (field.selectionStart ?? next.length) - (field.value.length - next.length))
            field.value = next
            field.setSelectionRange(caret, caret)
          }

          setTyped(next)

          if (visibleLengthOf(next) < maximumPlaceNameLength) {
            saidTheLimitRef.current = false
          } else if (!saidTheLimitRef.current) {
            saidTheLimitRef.current = true
            send(announce(t('announce.placeNameMax', { max: maximum })))
          }
        }}
      />
      <p className="rename-place-notes">
        <span className="rename-place-hint" id={hintId}>
          {t('favourites.rename.hint', { name: place.defaultName })}
        </span>
        <span className="rename-place-count" aria-hidden="true">
          {t('favourites.rename.count', { n: count, max: maximum })}
        </span>
        <span className="visually-hidden" id={countId}>
          {spokenCountOf(length)}
        </span>
      </p>
      <div className="rename-place-actions">
        <button type="submit" className="state-action state-action-primary" disabled={tooLong}>
          {t('favourites.rename.save')}
        </button>
        <button type="button" className="state-action" onClick={onCancel}>
          {t('favourites.rename.cancel')}
        </button>
      </div>
    </form>
  )
}
