# Changelog

What each published version of ussa changes for the people who use it, host it or contribute to it. The format is
based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html): below 1.0.0, any version may change anything.

Each date is the day the version went online at the official instance, in Swiss time. The source code is public from
0.7.1 on; the earlier versions are listed for the record.

## [Unreleased]

## [0.7.1] - 2026-12-08

### Security

- The server bounds what it accepts of a request: 4 kB at most, never expanded when compressed, and received within ten
  seconds. Before, a few requests were enough to slow it down for everyone or to fill its memory. No data was exposed.
  Whoever hosts an instance should update.

## [0.7.0] - 2026-12-08

### Added

- The iPhone: the app fits the edges of its screen, and the help explains how to install it from Safari and what an
  iPhone does differently.
- Activation inside the app, by pasting a link or scanning its QR code. The camera opens only when asked, and its image
  never leaves the phone.
- A setting to replace the activation, kept only once the server has accepted the new one.
- One access per person, which can be withdrawn without touching the others. Whoever hosts an instance manages them
  with the server's `accesses` command, which needs the new variable `APP_PUBLIC_ORIGIN`.
- A map that follows the rider, until they move it themselves.
- Landscape and wide screens: the map beside the departures, the rows in columns.
- A screen that says when the app itself has failed, and how to go on.
- « Licences et crédits », the licences of everything the app and its server use.
- A new symbol, new icons, and the signature « Avancer, maintenant. ».

### Changed

- The code is now under the GNU Affero General Public License, version 3 only.
- The precise position is looked for only while a screen that uses it is shown.
- `APP_ACCESS_TOKEN`, the token shared by every phone, is now optional.

### Fixed

- A position refused after a first one is now said, and the former position is forgotten.

## [0.6.1] - 2026-12-06

### Changed

- The list of departures runs to the bottom of the screen; its end scrolls clear of the map button.

## [0.6.0] - 2026-12-06

### Added

- The server's `totals-sums` command, which prints the sums of its anonymous daily counts over at least seven days.

### Changed

- The age of a board is now the age of its oldest data.
- After a refusal from the data provider or the map's source, the server's wait now outlasts a restart.
- The server deletes the map pieces it has not downloaded again for 90 days.

### Fixed

- An update fetched while a new version goes online can no longer mix the files of two versions.

## [0.5.0] - 2026-12-06

### Changed

- The app is now called ussa, « now » in Romansh, and its address is ussa.ch.

## [0.4.0] - 2026-12-05

### Added

- The app can be installed on the home screen, from Firefox and Chrome on Android.
- It opens without network, on the last board it received, shown with its age.
- A new version installs by itself at the next opening.

## [0.3.2] - 2026-12-04

No change in the app: the first version put online by the automated deployment.

## [0.3.0] - 2026-12-04

The first version online.

### Added

- The next departures around the rider as soon as the app opens, by line or by stop, for all of Switzerland.
- Every time marked as real-time or timetabled, the cancelled departures kept visible, and the age of the data shown
  once it is older than two minutes.
- The departures the rider can still catch on foot told apart from the others.
- The search for a stop, the choice of the means of transport, and lines that can be hidden.
- Favourite stops and saved places, kept on the phone only.
- A map of the stops and their platforms, the departures around a point chosen on it, and the departures of one line.
- The help inside the app.

[0.7.1]: https://github.com/ThomasMayor/ussa/releases/tag/v0.7.1
