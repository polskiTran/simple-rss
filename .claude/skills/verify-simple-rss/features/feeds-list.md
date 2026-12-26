# Feeds list

Feeds lists every Feed grouped by Rhythm under a Rhythm, Feed, Site and 30 days legend; its action cell counts the Subscriptions and holds Add a Feed and Import, and opens by itself when there are no Feeds. Each row is the Feed's name in its Rhythm colour, its site in grey, and its Feed Items over the last 30 days as a number.

## Sub-features

- `feeds-rows` shows name, site and 30-day count. The site is one line, cut with an ellipsis.
- `feeds-groups` groups by Rhythm under sticky labels, each group sorted by name.
- `feeds-add` reads an address (Reading <host>) into a preview of the Rhythm, the last Feed Item and up to four titles, lists a site's Declared Feeds to choose from, and subscribes, opening the new Feed. A Feed already followed says Already among your Subscriptions; a refused address offers Retry.
- `feeds-import` imports an OPML file and reports what it added.
- `feeds-note` says Waiting for first check, re-reading the list every 2 seconds for up to a minute, or why a Feed stopped answering, with Retry. A Retry that works says The Feed answered.
- `feeds-empty` says No Feeds yet, and a list that fails to load says so with Retry.

## How to get to it (user POV)

- Choose Feeds in the top bar.
- From an empty Digest, choose Add a Feed.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Subscribing paths boot their own service.

- **Journey.** Run `verify journey --feature feeds-list`. It passes: it subscribes from a site's address, imports an OPML file, and lists both Feeds after a reload. Look at its captures.
- **Render.** Run `verify sweep --tag feeds --screens feeds`. No findings at any target.
- **Rows and groups.** Run `unit tests/client/feeds.test.tsx -t "groups Subscriptions by Rhythm"`. It passes.
- **Add a Feed.** Run `spec tests/browser/subscriptions.spec.ts -g "subscribes to the Feed chosen"`. It passes, at phone width.
- **The address line.** Run `unit tests/client/feeds.test.tsx -t "Add a Feed"`. All pass: a bare host, a lone Feed, a Feed already followed, a refused address and a refused Subscribe.
- **Availability and Import.** Run `unit tests/client/feeds.test.tsx -t "Feed Availability|OPML import"`. All pass.
- **Failed load.** Run `verify sweep --tag feeds-failed --screens feeds --reads failed`, then `unit tests/client/feeds.test.tsx -t "a Feeds list that does not load"`. No findings, and both pass.
- **Proof.** Look at `feeds/d1180/feeds.png`, and `feeds/p320/feeds.png` for the site and count under a long name. The mock's `Benachrichtigungseinstellungsverwaltungsblog` row carries an availability note and Retry.

## Gotchas

- The mock answers no subscription write, so the sweep shows Add a Feed and Import idle only.
- Retry on a failing Feed is pinned in jsdom only, against stubbed answers. The one-minute polling limit is pinned nowhere. Check them by hand on `verify live` if you change them.
- `northwind-industries-holdings.example.com` as a name is an address, so a break inside it is not a finding.
- The 26-week Cadence squares are on an opened Feed, not on this list. See [Feed](./feed.md).
