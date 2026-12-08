import {
  type FavouriteStop,
  MoveDirection,
  never,
  type RemovedFavourite,
  type SavedPlace,
} from '@nearby-departures/core'
import { StopModes, StopModesPlace } from '../board/stop-modes.tsx'
import { stopDisplayName, stopLocality } from '../board/stop-name.ts'
import { t } from '../i18n/t.ts'
import { RenamePlaceForm } from '../place/rename-place.tsx'
import { FocusMark, focusMarkOf, focusMarkSelector } from '../ui/dom-marks.ts'
import { MoveIcon, PinIcon, RemoveIcon, RenameIcon, UndoIcon } from '../ui/icons.tsx'
import { shownEntryName } from './entry-name.ts'

export type FocusFinder = (list: HTMLElement) => HTMLElement | null

function controlOf(list: HTMLElement, selector: string, matches: (control: HTMLElement) => boolean) {
  return [...list.querySelectorAll<HTMLElement>(selector)].find(matches) ?? null
}

export function undoControl(list: HTMLElement): HTMLElement | null {
  return list.querySelector<HTMLElement>(focusMarkSelector(FocusMark.Undo))
}

export function openControlOf(entryId: string): FocusFinder {
  return (list) => controlOf(list, '[data-favourite-id]', (control) => control.dataset.favouriteId === entryId)
}

function moveControlOf(entryId: string, direction: MoveDirection): FocusFinder {
  return (list) =>
    controlOf(
      list,
      '[data-move-of]',
      (control) => control.dataset.moveOf === entryId && control.dataset.move === direction,
    )
}

function rowEditControlOf(entryId: string): FocusFinder {
  return (list) => controlOf(list, '[data-edit-of]', (control) => control.dataset.editOf === entryId)
}

export function movedRowControlOf(entryId: string, direction: MoveDirection): FocusFinder {
  return (list) => moveControlOf(entryId, direction)(list) ?? rowEditControlOf(entryId)(list)
}

export function renameControlOf(placeId: string): FocusFinder {
  return (list) => controlOf(list, '[data-rename-of]', (control) => control.dataset.renameOf === placeId)
}

function moveLabelOf(direction: MoveDirection, stop: string): string {
  switch (direction) {
    case MoveDirection.Up:
      return t('favourites.moveUp', { stop })
    case MoveDirection.Down:
      return t('favourites.moveDown', { stop })
    default:
      return never(direction)
  }
}

function isAtEnd(index: number, count: number, direction: MoveDirection): boolean {
  switch (direction) {
    case MoveDirection.Up:
      return index === 0
    case MoveDirection.Down:
      return index === count - 1
    default:
      return never(direction)
  }
}

export interface RowPlace {
  index: number
  count: number
  editing: boolean
  onOpen: () => void
  onMove: (direction: MoveDirection) => void
  onRemove: () => void
}

interface EditedEntry {
  id: string
  name: string
}

function EditControls({ entry, index, count, onMove, onRemove }: RowPlace & { entry: EditedEntry }) {
  const { name } = entry

  return (
    <>
      {[MoveDirection.Up, MoveDirection.Down].map((direction) =>
        isAtEnd(index, count, direction) ? (
          <span key={direction} className="favourite-edit-spacer" />
        ) : (
          <button
            key={direction}
            type="button"
            className="favourite-edit-control"
            aria-label={moveLabelOf(direction, name)}
            data-move={direction}
            data-move-of={entry.id}
            data-edit-of={entry.id}
            onClick={() => {
              onMove(direction)
            }}
          >
            <MoveIcon size={24} up={direction === MoveDirection.Up} />
          </button>
        ),
      )}
      <button
        type="button"
        className="favourite-edit-control"
        aria-label={t('favourites.remove', { stop: name })}
        data-edit-of={entry.id}
        onClick={onRemove}
      >
        <RemoveIcon size={24} />
      </button>
    </>
  )
}

export function FavouriteRow({ favourite, ...place }: RowPlace & { favourite: FavouriteStop }) {
  const stop = stopDisplayName(favourite.name)
  const locality = stopLocality(favourite.name)

  return (
    <li className="favourite-row">
      <button
        type="button"
        className="search-result favourite-open"
        data-favourite-id={favourite.id}
        onClick={place.onOpen}
      >
        <span className="search-result-text">
          <span className="search-result-name">{stop}</span>
          <span className="favourite-sub">
            {locality === undefined ? null : <span className="search-result-locality">{locality}</span>}
            {favourite.removedFromStopList ? (
              <span className="favourite-removed-mark">{t('board.stopNotFoundShort')}</span>
            ) : null}
          </span>
        </span>
        <StopModes modes={favourite.modes} place={StopModesPlace.FavouriteRow} />
      </button>
      {place.editing ? <EditControls entry={{ id: favourite.id, name: stop }} {...place} /> : null}
    </li>
  )
}

export interface PlaceRenaming {
  open: boolean
  onOpen: () => void
  onSubmit: (typed: string) => void
  onCancel: () => void
}

export function PlaceRow({ saved, renaming, ...place }: RowPlace & { saved: SavedPlace; renaming: PlaceRenaming }) {
  const quoted = t('place.quoted', { name: saved.name })

  if (place.editing && renaming.open) {
    return (
      <li className="favourite-row favourite-row-renaming">
        <RenamePlaceForm place={saved} onSubmit={renaming.onSubmit} onCancel={renaming.onCancel} />
      </li>
    )
  }

  return (
    <li className="favourite-row">
      <button
        type="button"
        className="search-result favourite-open favourite-place-open"
        data-favourite-id={saved.id}
        onClick={place.onOpen}
      >
        <PinIcon size={24} />
        <span className="search-result-text">
          <span className="search-result-name">
            <span className="visually-hidden">{t('place.label')}</span>
            {saved.name}
          </span>
        </span>
      </button>
      {place.editing ? (
        <span className="favourite-edit-group">
          <button
            type="button"
            className="favourite-edit-control"
            aria-label={t('favourites.rename', { name: quoted })}
            data-rename-of={saved.id}
            onClick={renaming.onOpen}
          >
            <RenameIcon size={24} />
          </button>
          <EditControls entry={{ id: saved.id, name: quoted }} {...place} />
        </span>
      ) : null}
    </li>
  )
}

export function UndoRow({ removed, onUndo }: { removed: RemovedFavourite; onUndo: () => void }) {
  const stop = shownEntryName(removed.favourite)

  return (
    <li className="favourite-undo">
      <UndoIcon size={20} />
      <span className="favourite-undo-text">{t('favourites.undo.text', { stop })}</span>
      <button
        type="button"
        className="favourite-undo-action"
        aria-label={t('favourites.undo.name', { stop })}
        {...focusMarkOf(FocusMark.Undo)}
        onClick={onUndo}
      >
        {t('favourites.undo.action')}
      </button>
    </li>
  )
}
