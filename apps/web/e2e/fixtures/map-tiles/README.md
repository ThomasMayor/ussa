# Recorded map tiles

19 vector tiles of the OpenStreetMap Foundation's Shortbread tile set, recorded once on 2026-12-01 with
`pnpm --filter @nearby-departures/web record-map-tiles --contact <address>` from
`https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt` (one request per tile, one second apart, with the
owner's agreement). Each file `<z>-<x>-<y>.mvt` holds the decoded bytes as the HTTP client hands them over;
`recorded.json` holds each answer's status, size and response headers. The script never asks again for a tile that
is already here.

- 12 tiles of zoom 14 around Bel-Air and Cornavin (x 8470 to 8472, y 5814 to 5817; Bel-Air and Cornavin are both in
  14-8471-5815), 1 in Annemasse (14-8475-5816);
- Geneva at zooms 9 to 13 (9-264-181, 10-529-363, 11-1058-726, 12-2117-1453, 13-4235-2907);
- 1 tile of the open Atlantic (14-6000-6000): 35 bytes, an `ocean` layer.

What they showed (research R4): every tile is a sequence of whole layers and nothing else; the answers are
compressed with Brotli on the way and carry `Cache-Control: public,max-age=300,…`, a `Last-Modified` and no `ETag`;
the largest is 537 kB decoded (301 kB as gzip); no answer was an empty body.

Map data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright. These tiles are an extract of the
OpenStreetMap database, made available under the Open Database License (ODbL) 1.0,
https://opendatacommons.org/licenses/odbl/1-0/; the app's own licence does not apply to them.

The E2E helper `apps/web/e2e/map-fixtures.ts` serves these files for `/v1/map/tiles/*` and answers any other tile as
the server does: 404 outside the covered area, 503 `MapUnavailable` inside it.
