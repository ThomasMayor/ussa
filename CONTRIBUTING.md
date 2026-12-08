# Contributing to ussa

Thank you for considering it. ussa is a personal project, maintained in free time by one person: there is no promised
delay for an answer, a review or a release, and a good contribution can still be declined because it does not fit the
project.

## Before you write code

Open an issue first for anything beyond a small correction, and say what problem it solves for a traveller. Ideas that
add a tap, a wait, an account, a tracker or a third-party request to the app will not be accepted.

For a security problem, do not open an issue: read [SECURITY.md](SECURITY.md).

## What a change should look like

- It does one thing, with the tests that prove it. The rules of the domain live in `packages/core`, written test
  first.
- These commands pass:

  ```bash
  pnpm typecheck
  pnpm lint
  pnpm format:check
  pnpm test
  pnpm --filter @nearby-departures/web build
  pnpm --filter @nearby-departures/server build
  ```

- The code is in English, the names carry the meaning, and comments are rare. The texts the app shows are in French,
  in `apps/web/src/i18n/fr.ts`, never in the components.
- No test calls a provider. Never commit a key, a token, an activation link, or a recording that shows where you live.
- A new dependency needs a good reason and a licence compatible with the AGPL; the web build checks it.

## How your contribution travels

This repository receives published versions only (see the [README](README.md#about-this-repository)). A pull request
is therefore never merged here with the button:

1. It is discussed and reviewed here, like anywhere else.
2. Once accepted, its commits are applied to the private development repository. You stay their author, with your
   sign-off.
3. They come back here in the commit of the next version. That commit names you in a `Co-authored-by` line, with the
   address of your own commits, and [CHANGELOG.md](CHANGELOG.md) names you beside the change.
4. The pull request is then closed, with a link to that version.

Use an address you accept to see published, such as the private one GitHub offers. If you prefer another name in the
changelog or in that line, or none at all, say so in the pull request.

## Licence and sign-off

Your contribution is under the licence of the project, the GNU AGPL version 3 only (`AGPL-3.0-only`). You keep your
copyright, and there is no other agreement to sign.

Each commit carries a sign-off, by which you certify the [Developer Certificate of Origin
1.1](https://developercertificate.org/): in short, that you wrote the change or have the right to submit it under this
licence. `git commit --signoff` adds the line:

```text
Signed-off-by: Your Name <your.address@example.com>
```

If part of it comes from elsewhere, from another project or from a tool that generates code, say so in the pull
request.
