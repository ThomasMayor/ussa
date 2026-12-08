# ussa

**The next departures around you, as soon as you open the app.**

ussa (« now » in Romansh, always in lower case) is a web app for public transport in Switzerland. It finds where you
are and lists, without a single tap, the next real-time departures from the stops around you. The question it answers
is: which one should I run for?

It covers the whole country and is tuned for Geneva. Its interface is in French for now.

> **Experimental.** ussa is a personal project, below version 1.0, used by its author and very few people. Any version
> can change anything, and nobody guarantees that the times are right: check with the operator when it matters.

ussa is independently developed and maintained by Thomas Mayor, with AI-assisted development, testing and code
reviews.

## What it stands for

- **Speed of decision.** Opening the app is enough. A feature that adds a tap or a wait to that has to justify itself.
- **Honest times.** A timetabled time is never shown as real-time, cancelled departures stay visible, and data that is
  no longer fresh says its age.
- **Privacy.** No advertising, no user account, no tracking. Your position is used to answer the request and is
  neither stored nor shared. Favourites, saved places and settings are kept on your phone only. The app asks nothing
  of third parties: its server alone talks to the data providers, which see the stops and the map pieces it asks for,
  never your position or your phone. The next section says what that server keeps.
- **Independence.** ussa is not affiliated with Transports publics genevois, CFF or any other operator.

## What the server keeps

- **Anonymous counts per day**, such as how many boards it answered. They hold no position, no stop, no address and no
  token.
- **The map pieces it downloaded**, once for everyone. They show which areas were viewed and roughly when. Nothing in
  them says by whom, but with very few users it can be guessed.
- **The list of accesses**: for each, a fingerprint of its token, its dates and an optional label, and nothing of its
  use.
- **A technical log**: one line per request, with its time, its kind, its result and its duration. No position, no
  search, no address of a phone and no token. It is limited by its size, not in time. With very few users, it can tell
  when someone used the app.

## What it does

- The departures around you, by line or by stop, the ones you can still catch on foot told apart from the others.
- Favourite stops and saved places, reopened without a tap.
- A map of the stops and their platforms, which follows you, and the departures around any point you choose on it.
- The departures of one line, the search for a stop, the choice of the means of transport, hidden lines.
- Installation on the home screen (Android and iPhone), opening without network on the last board received, updates
  that install by themselves.
- Screens made to be read with a screen reader (the map apart), in light and dark, upright and lying down.

[CHANGELOG.md](CHANGELOG.md) says what each version brought.

## Using it

The official instance is [ussa.ch](https://ussa.ch). It is open by invitation only at the moment: without a personal
activation link, the app opens but shows no departure.

You can also host your own instance: [docs/installation.md](docs/installation.md). You need your own access to the
data provider. No key, no token and no data of the official instance comes with this repository.

## How it is built

A monorepo in TypeScript, managed with pnpm:

| Folder | What it holds |
|---|---|
| `packages/core` | The rules, without any provider: departures, grouping, times, what can be caught, the API's schemas |
| `packages/ojp` | The requests and the answers of OJP 2.0, the Swiss real-time service |
| `apps/server` | A Fastify server: the index of the stops, the departures, the guard of the provider's quota, the map relay, the accesses. It also serves the web app |
| `apps/web` | The web app: Preact, Vite, MapLibre for the map, a service worker for the opening without network |

The phone talks to this server only. The server asks the providers, keeps their answers for a few seconds so that the
same question costs one request, and stops well before their limits.

## Building and testing it

You need [Node.js 26](https://nodejs.org) (`.nvmrc`) and [pnpm](https://pnpm.io) in the version `package.json` names.
No key and no network access to a provider are needed: the tests use recorded answers.

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test                                       # the unit tests
pnpm --filter @nearby-departures/web build      # also checks the size budgets and the licences
pnpm --filter @nearby-departures/server build
```

The end-to-end tests run in real browsers, against recorded boards. They take a while, and draw the map with the
graphics chip; `E2E_RENDERER=cpu` draws it on the processor:

```bash
pnpm --filter @nearby-departures/web exec playwright install chromium webkit
pnpm e2e us1-glance                             # one file
pnpm e2e                                        # everything
```

`nearby-departures` was the project's first name and stays the technical name of its packages.

## Where the data comes from

| Data | Source | What you have to respect |
|---|---|---|
| Timetables, real time, stops and platforms | [opentransportdata.swiss](https://opentransportdata.swiss) | Its [terms of use](https://opentransportdata.swiss/en/terms-of-use/): name the source with its address, publish under your own name, keep the data up to date. The real-time service needs a personal key and has limits |
| Map | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, through the OpenStreetMap Foundation's [vector tiles](https://operations.osmfoundation.org/policies/vector/) | The credit on the map; the Foundation's policy, which asks a server that relays its tiles to keep them and to give a contact |
| Colours of the TPG lines | [tpg.ch](https://www.tpg.ch/fr/lignes) | The mention of the source |

The files under `packages/ojp/test/fixtures/`, `apps/server/test/fixtures/` and `apps/web/e2e/fixtures/` are
**historical recordings made for the tests**. They are not operational data, and are not kept up to date. Never show
them to a traveller as current departures. [NOTICE](NOTICE) gives the source and the terms of each.

## About this repository

This repository receives the published versions, one commit and one tag for each, from 0.7.1 on. It does not receive
every commit of the development, which happens in a private repository along with the author's working notes.

- `main` is always the last published version. To get the exact source of another one, take its tag: the source of
  version 0.7.1 is [`v0.7.1`](https://github.com/ThomasMayor/ussa/tree/v0.7.1).
- The source of a version is published just before that version goes online. A correction of a security problem can go
  online first, and its source follows once the official instance is safe.
- Some test names, notes and messages cite references such as `FR-012`, `R7` or `D58`, or documents that are not here.
  They point to those working notes, and you can ignore them.

Contributions are welcome and go through that private repository before they come back here in a version, with their
author's name: [CONTRIBUTING.md](CONTRIBUTING.md). For a security problem, read [SECURITY.md](SECURITY.md) first.

## Licence

Copyright © 2026 Thomas Mayor and the contributors named in the changelog.

The code is free software under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`),
without any warranty. You can use it, study it, modify it and redistribute it, for any purpose. If you give a version
to others, or let them use a modified one over a network, you owe them its source code under the same licence.

The name « ussa », its signature and its graphic identity mark the official app. You can copy and redistribute this
repository with them. A modified version that you give to others as an app takes its own name and identity:
[docs/changing-the-identity.md](docs/changing-the-identity.md) says how. The libraries, the fonts and the data of
others keep their own terms. [NOTICE](NOTICE) says exactly what is what.
