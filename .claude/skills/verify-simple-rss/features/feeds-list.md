# Feeds list

Feeds lists every Feed grouped by Rhythm under a Rhythm, Feed, Site and 30 days legend; its action cell counts the Subscriptions and holds Add a Feed and Import, and opens by itself when there are no Feeds. Each row is the Feed's name in its Rhythm colour, its site in grey, and its Feed Items over the last 30 days as a number.

## Sub-features

- `feeds-rows` shows name, site and 30-day count. The site is one line, cut with an ellipsis.
- `feeds-groups` groups by Rhythm under sticky labels, each group sorted by name.
- `feeds-add` reads an address (Reading <host>) into a preview of the Rhythm, the last Feed Item and up to four titles, lists a site's Declared Feeds to choose from, and subscribes, opening the new Feed. A Feed already followed says Already among your Subscriptions; a refused address offers Retry.
- `feeds-import` imports an OPML file and reports what it added.
- `feeds-note` says Waiting for first check, re-reading the list every 2 seconds for up to a minute, or why a Feed stopped answering, with Retry. A Retry that works says The Feed answered.
- `feeds-empty` says No Feeds yet.

## How to get to it (user POV)

- Choose Feeds in the top bar.
- From an empty Digest, choose Add a Feed.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Subscribing paths boot their own service.

- **Render.** Run `verify sweep --tag feeds --screens feeds`. No findings at any target.
- **Real path.** Run `spec tests/browser/subscriptions.spec.ts -g "lists the Feed with its site"`. It passes.
- **Add a Feed.** Run `spec tests/browser/subscriptions.spec.ts -g "subscribes to the Feed chosen"`. It passes on desktop and phone.
- **Bare host.** Run `spec tests/browser/add-feed.spec.ts`. Enter on `lowtechmagazine.com` looks it up.
- **Phone.** Run `spec tests/browser/subscriptions.spec.ts -g "keeps the same structure on the phone"`. It passes.
- **Proof.** Look at `feeds/d1180/feeds.png`, and `feeds/p320/feeds.png` for the site and count under a long name. The mock's `Benachrichtigungseinstellungsverwaltungsblog` row carries an availability note and Retry.

## Gotchas

- The mock answers no subscription write, so the sweep shows Add a Feed and Import idle only.
- No spec covers Retry on a failing Feed, Import, or the polling limit. Check them by hand against a spec-booted service if you change them.
- `northwind-industries-holdings.example.com` as a name is an address, so a break inside it is not a finding.
- The 26-week Cadence squares are on an opened Feed, not on this list. See [Feed](./feed.md).
