# Recorded OJP answers

Answers of the OJP 2.0 service of opentransportdata.swiss (`https://opentransportdata.swiss`), each recorded once by
`pnpm --filter @nearby-departures/ojp record-fixture` with the request that was sent (the key is never in it) and the
time it was sent (`*.request.xml`, `*.response.xml`, `*.meta.json`). `derived/` holds answers changed by hand from a
recorded one, for cases the service did not give.

Source: opentransportdata.swiss, under its terms of use (`https://opentransportdata.swiss/en/terms-of-use/`). These are
dated test recordings: they are never shown to a rider and never kept up to date, so they say nothing about today's
departures. Whoever needs the data asks the source.
