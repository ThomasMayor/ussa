import { FavouriteKind, type SavedPlaceEntry } from '@nearby-departures/core'

export const maison: SavedPlaceEntry = {
  kind: FavouriteKind.Place,
  id: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
  name: 'Maison',
  defaultName: "Près de l'arrêt Bel-Air",
  latitude: 46.20431,
  longitude: 6.14207,
}

export const bureau: SavedPlaceEntry = {
  kind: FavouriteKind.Place,
  id: '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22',
  name: 'Lieu enregistré',
  defaultName: 'Lieu enregistré',
  latitude: 46.21021,
  longitude: 6.14245,
}
