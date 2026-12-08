import {
  type FavouriteEntry,
  FavouriteKind,
  type MoveDirection,
  movedFavourite,
  never,
  placeAfterMove,
  type RemovedFavourite,
  renamedPlace,
  type SavedPlaceEntry,
  withoutFavourite,
  withRenamedPlace,
  withRestoredFavourite,
} from '@nearby-departures/core'
import type { ComponentChildren } from 'preact'
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { announce, spokenPlaceName } from '../i18n/announce.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { FocusMark, focusMarkSelector } from '../ui/dom-marks.ts'
import { useScreenMessages } from '../ui/screen-message.tsx'
import { shownEntryName, spokenEntryName } from './entry-name.ts'
import {
  FavouriteRow,
  type FocusFinder,
  movedRowControlOf,
  openControlOf,
  PlaceRow,
  renameControlOf,
  type RowPlace,
  UndoRow,
  undoControl,
} from './favourite-rows.tsx'
import { useFavouriteStore } from './favourite-toggle.tsx'

export interface FavouritesListProps {
  title: string
  empty: ComponentChildren
  undo: RemovedFavourite | undefined
  onUndoChange: (undo: RemovedFavourite | undefined) => void
  onOpen: (entry: FavouriteEntry) => void
}

export function FavouritesList({ title, empty, undo, onUndoChange: setUndo, onOpen }: FavouritesListProps) {
  const { favourites: entries, update } = useFavouriteStore()
  const { show } = useScreenMessages()
  const { send } = useAnnouncer()
  const headingId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const placeRef = useRef<HTMLDivElement>(null)
  const showsRows = entries.length > 0 || undo !== undefined
  const showedRowsRef = useRef(showsRows)
  const [editing, setEditing] = useState(false)
  const [renamedPlaceId, setRenamedPlaceId] = useState<string | undefined>(undefined)
  const [focusAfter, setFocusAfter] = useState<FocusFinder | undefined>(undefined)

  useLayoutEffect(() => {
    const list = listRef.current
    if (focusAfter === undefined || list === null) {
      return
    }

    focusAfter(list)?.focus()
    setFocusAfter(undefined)
  }, [focusAfter, entries, undo, renamedPlaceId])

  useLayoutEffect(() => {
    const leftWithTheRows = showedRowsRef.current && !showsRows
    showedRowsRef.current = showsRows
    const active = document.activeElement

    if (leftWithTheRows && (active === null || active === document.body || !active.isConnected)) {
      placeRef.current?.querySelector<HTMLElement>(focusMarkSelector(FocusMark.Title))?.focus()
    }
  }, [showsRows])

  const focusNext = (finder: FocusFinder) => {
    setFocusAfter(() => finder)
  }

  const tellRefusal = (shownWhat: string, spokenWhat: string) => {
    show({ text: t('refused.message', { what: shownWhat }), subject: 'favourites' })
    send(announce(t('refused.message', { what: spokenWhat })))
  }

  const refuse = (whatOf: (name: string) => string, entry: FavouriteEntry) => {
    tellRefusal(whatOf(shownEntryName(entry)), whatOf(spokenEntryName(entry)))
  }

  const move = (entry: FavouriteEntry, index: number, direction: MoveDirection) => {
    setUndo(undefined)
    setRenamedPlaceId(undefined)
    void update((store) => ({
      ...store,
      favourites: movedFavourite(store.favourites, entry.id, direction),
    })).then((kept) => {
      if (!kept) {
        refuse((stop) => t('refused.favouriteMove', { stop }), entry)
        return
      }

      const position = placeAfterMove(index, direction) + 1
      focusNext(movedRowControlOf(entry.id, direction))
      send(
        announce(
          t('announce.favouriteMoved', {
            stop: spokenEntryName(entry),
            position: numberText(position),
            count: numberText(entries.length),
          }),
        ),
      )
    })
  }

  const remove = (entry: FavouriteEntry) => {
    const { removed } = withoutFavourite([...entries], entry.id)

    if (removed === undefined) {
      return
    }

    setUndo(removed)
    setRenamedPlaceId(undefined)
    void update((store) => ({
      ...store,
      favourites: withoutFavourite(store.favourites, entry.id).favourites,
    })).then((kept) => {
      if (!kept) {
        setUndo(undefined)
        refuse((stop) => t('refused.favouriteRemove', { stop }), entry)
        return
      }

      focusNext(undoControl)
      send(announce(t('announce.favouriteRemovedUndo', { stop: spokenEntryName(entry) })))
    })
  }

  const restore = (removed: RemovedFavourite) => {
    const entry = removed.favourite
    void update((store) => ({ ...store, favourites: withRestoredFavourite(store.favourites, removed) })).then(
      (kept) => {
        if (!kept) {
          refuse((stop) => t('refused.favouriteRestore', { stop }), entry)
          return
        }

        setUndo(undefined)
        focusNext(openControlOf(entry.id))
        send(announce(t('announce.favouriteRestored', { stop: spokenEntryName(entry) })))
      },
    )
  }

  const rename = (place: SavedPlaceEntry, typed: string) => {
    const renamed = renamedPlace(place, typed)

    if (renamed === undefined) {
      return
    }

    void update((store) => {
      const favourites = withRenamedPlace(store.favourites, place.id, typed)

      return favourites === undefined || favourites === store.favourites ? store : { ...store, favourites }
    }).then((kept) => {
      if (!kept) {
        tellRefusal(
          t('refused.placeRename', { name: place.name }),
          t('refused.placeRename', { name: spokenPlaceName(place.name) }),
        )
        return
      }

      setRenamedPlaceId(undefined)
      focusNext(renameControlOf(place.id))
      send(announce(t('announce.placeRenamed', { name: spokenPlaceName(renamed.name) })))
    })
  }

  const rowOf = (entry: FavouriteEntry, index: number) => {
    const place: RowPlace = {
      index,
      count: entries.length,
      editing,
      onOpen: () => {
        setUndo(undefined)
        onOpen(entry)
      },
      onMove: (direction) => {
        move(entry, index, direction)
      },
      onRemove: () => {
        remove(entry)
      },
    }

    switch (entry.kind) {
      case FavouriteKind.Stop:
        return <FavouriteRow key={entry.id} favourite={entry} {...place} />
      case FavouriteKind.Place:
        return (
          <PlaceRow
            key={entry.id}
            saved={entry}
            renaming={{
              open: renamedPlaceId === entry.id,
              onOpen: () => {
                setUndo(undefined)
                setRenamedPlaceId(entry.id)
              },
              onSubmit: (typed) => {
                rename(entry, typed)
              },
              onCancel: () => {
                setRenamedPlaceId(undefined)
                focusNext(renameControlOf(entry.id))
              },
            }}
            {...place}
          />
        )
      default:
        return never(entry)
    }
  }

  const rows = entries.map(rowOf)
  const undoRow =
    undo === undefined ? null : (
      <UndoRow
        key={`undo ${undo.favourite.id}`}
        removed={undo}
        onUndo={() => {
          restore(undo)
        }}
      />
    )
  const undoAt = undo === undefined ? rows.length : Math.min(undo.index, rows.length)

  if (!showsRows) {
    return (
      <div className="favourites-place" ref={placeRef}>
        {empty}
      </div>
    )
  }

  return (
    <section className="favourites" aria-labelledby={headingId}>
      <div className="settings-section-head">
        <h2 className="settings-section-title" id={headingId} tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          className="text-button"
          aria-pressed={editing}
          onClick={() => {
            setUndo(undefined)
            setRenamedPlaceId(undefined)
            setEditing((was) => !was)
          }}
        >
          {t('favourites.edit')}
        </button>
      </div>
      <ul
        className={editing ? 'favourites-list favourites-list-editing' : 'favourites-list'}
        aria-labelledby={headingId}
        ref={listRef}
      >
        {[...rows.slice(0, undoAt), undoRow, ...rows.slice(undoAt)]}
      </ul>
    </section>
  )
}
