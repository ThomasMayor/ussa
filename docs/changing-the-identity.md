# Giving a modified version its own identity

A modified version of ussa that you give to other people as an app (a build, a package, a service they reach over a
network) takes another name and another identity: see section 2 of [NOTICE](../NOTICE). A version you modify for
yourself, or source code you publish as a fork, can keep them.

Nothing here is a technical obstacle: the app builds with any name and any drawing.

## What to replace

| What | Where |
|---|---|
| The name | `apps/web/src/app-name.ts`, the one place. The page, the web manifest and the texts take it from there |
| The signature and the description | The constant `signature` and the key `app.description` of `apps/web/src/i18n/fr.ts` |
| The icons | `docs/design/brand/icons.svg`, then the command below |
| The icon shown in À propos | `apps/web/src/about/brand-icon.tsx` |
| The illustration of internal errors | `apps/web/src/errors/internal-error.svg` |
| The author, the links and the origin of the name | The keys `about.*` of `apps/web/src/i18n/fr.ts`, and the two addresses at the top of `apps/web/src/about/about-screen.tsx` |
| How your server introduces itself to the providers | `requestorRef` in `packages/ojp/src/stop-event-request.ts`, `userAgent` in `packages/ojp/src/ojp-client.ts`, `serverUserAgent` in `apps/server/src/remote-files/bounded-download.ts`, and the name beside the contact in `apps/server/src/map/tile-relay.ts` |

Keep the copyright notice, the mention of the licence and « Licences et crédits »: the licence asks for them. Add your
own copyright for what you wrote, say that your version is modified, with a date, and give the people who use it a
link to its source code (section 13 of the licence).

The names of the packages (`@nearby-departures/…`) are technical and appear nowhere in the app. You can leave them.

## The icons

1. Draw your icon in `docs/design/brand/icons.svg`, which holds three symbols of 108 by 108: `icon`, `icon-small` for
   the browser's tab, and `icon-mono`, in black on a transparent ground.
2. The command checks that `icon` is still the drawing of reference, so copy its content into the symbol `d5c` of
   `docs/design/006/Logo 006.dc.html`.
3. Cut the six image files, with the browser that Playwright installs:

   ```bash
   pnpm --filter @nearby-departures/web exec playwright install chromium
   pnpm --filter @nearby-departures/web build-icons
   ```

## The tests that hold the identity

Some tests describe the official identity on purpose, and fail until you describe yours:

- `apps/web/scripts/build-icons.test.ts` (the shape and the colours of the symbol);
- `apps/web/scripts/page-texts.test.ts` (the description);
- `apps/web/test/about/about-screen.test.tsx` (À propos);
- `apps/web/test/activation/activation-copy.test.ts` and `apps/web/test/i18n/t.test.ts` (the name in the texts);
- `apps/web/test/errors/internal-error-drawing.test.tsx` (the illustration, compared with
  `docs/design/006/internal-error.svg`);
- `apps/web/e2e/006-us7-identity.spec.ts` (the whole, in a browser);
- where your server gives its name to the providers: `ojp-client.test.ts` and `stop-event-request.test.ts` in
  `packages/ojp/test/`, and `remote-files.test.ts`, `tile-relay.test.ts`, `tile-relay-gate.test.ts`,
  `tpg-colour-copy.test.ts` and `tpg-lines-parse.test.ts` in `apps/server/test/`.
