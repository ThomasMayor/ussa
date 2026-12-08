# Server test fixtures

The transport data here come from opentransportdata.swiss (`https://opentransportdata.swiss`; terms:
`https://opentransportdata.swiss/en/terms-of-use/`). They are dated samples for the tests, never shown to a rider and
never kept up to date: whoever needs the data takes them at the source.

## `atlas-sample.csv`

53 rows copied unchanged, with the full header and the BOM, from the atlas `service-point-v2` file
`actual-date-swiss-service-point.csv` downloaded on 2026-11-18 (see `docs/research/05-nearby-stops.md`):
- every stop kept by the filter of research R6 within 450 m of the five density points of research 05
  (Cornavin, Bel-Air, Plainpalais, Vernier village, Veyrier Tournettes), so that the nearby query can be checked
  against the measured densities up to 400 m;
- one row for each filter rule: REVOKED, DRAFT, OUT_OF_ORDER, `stopPoint=false`, `hasGeolocation=false`,
  ELEVATOR only;
- French stops with `UNKNOWN` modes, a `BUS|UNKNOWN` stop, a `BUS|TRAM` stop, and one stop for each remaining
  atlas mode (CABLE_RAILWAY, CHAIRLIFT, CABLE_CAR, METRO, RACK_RAILWAY, BOAT).

## `gtfs-stops-sample.txt`

15 rows copied unchanged, with the header and the BOM, from the GTFS `stops.txt` of the Swiss timetable 2026
(extracted on 2026-11-18): French SNCF stations inside and outside the Léman Express area, French coach stops
(`8715…`, `8755…`), a parent station, a station abroad, and a Swiss stop with two quays.

## `tpg-lignes.html`

An invented page with the structure of the TPG page `https://www.tpg.ch/fr/lignes` (the one `<script>` element that
holds `lignes={…}`; see `docs/research/10-line-colours.md`). Only the 93 line numbers and their colours are real, as in
`docs/research/data-tpg-line-colours.json` (source: tpg, Transports publics genevois); the rest is made up. It replaced
a copy of the page on 2026-12-07 (006 research R22), so that the repository holds no page of someone else.

## `traffic-points.geneva.csv` and `atlas-sample-map.csv`

Rows copied unchanged, with the full header and the BOM, from the two atlas files downloaded on 2026-12-01 (public
open data of opentransportdata.swiss): the traffic points `actual-date-world-traffic-point.csv` (`traffic-point-v2`,
research R7 of feature 003) and the service points `actual-date-swiss-service-point.csv` of the same day.

- `atlas-sample-map.csv`, 18 stops: every stop kept by the filter within 400 m of Bel-Air or of Cornavin (14 stops,
  the Genève railway station among them), Jonction, Rive, and in Annemasse a TPG stop (Parc Montessuit) and a TAC
  stop (Louis Lachenal). `atlas-sample.csv`, whose 47 stops other tests count, is not touched.
- `traffic-points.geneva.csv`, 91 rows: every traffic point of those 18 stops (82 boarding platforms with a
  designation and a position, two platforms without a designation at the TAC stop, four `BOARDING_AREA` rows of the
  railway station), plus one `BOARDING_AREA` row and one platform without coordinates from elsewhere (both dropped
  by the parser) and one platform whose designation is a sentence (« Ascenseur extérieur quai 2 », dropped: longer
  than 8 characters).

The E2E fixtures `apps/web/e2e/fixtures/map-stops.*.json` are built from these two files
(`pnpm --filter @nearby-departures/web build-map-fixtures`).

