# Feed

One Feed opened from Feeds, a search or a Feed Item's attribution. The wall label holds the way back. The main columns hold the Feed's name in its Rhythm colour, its site, its description, a line of facts, its 26-week Cadence, and its Feed Items by day. Refresh now, Edit, Unsubscribe, the Polling interval and the Reading Source live in its action cell.

## Sub-features

- `feed-identity` shows the name, the site as a link to its home page, the description when it has one, and the Rhythm, the Feed Items across the last 30 days, its availability and the day it was subscribed.
- `feed-cadence` draws 26 weeks of days as squares toned by how many Feed Items each day brought. Choosing a square shows that day's Feed Items.
- `feed-items` lists the Feed's Feed Items by day under a Day, Title and Time legend.
- `feed-edit` sets a custom name and description in place without moving the Feed Items, and clearing them restores the Feed's own.
- `feed-cell` refreshes now, sets the Polling interval and the Reading Source, and asks before unsubscribing. Unsubscribing leaves for Feeds; the Feed's saved Feed Items stay in the Library.
- `feed-search` scopes the search line to this Feed.
- `feed-missing` says a Feed isn’t among your Subscriptions when its address names one that is gone. A failed load offers Retry.
- `feed-loading` holds the identity, the Cadence and the rows with placeholders until the Feed and its Feed Items arrive.

## How to get to it (user POV)

- Choose a Feed's name on Feeds.
- Choose a Feed's name in a row of the Digest, the Library or Search results, or in the Reader View's wall label.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Editing, polling and unsubscribing paths boot their own service.

- **Journey.** Run `verify journey --feature feed`. It passes: it renames, retimes and refreshes a Feed, reloads, then unsubscribes with a saved Feed Item left in the Library. Look at its captures.
- **Render.** Run `verify sweep --tag feed --screens feed`. No findings at any target.
- **Cell.** Run `verify sweep --tag feed-cell --screens feed --targets d1180,p320 --cell open`. No findings.
- **Open.** Run `unit tests/client/feed.test.tsx -t "opening one Feed"`. All pass, including a day picked on the Cadence.
- **Reading Source.** Run `spec tests/browser/subscriptions.spec.ts -g "changes the Reading Source by keyboard"`. It passes.
- **Manage.** Run `unit tests/client/feed.test.tsx -t "managing one Feed"`. All pass: the Polling interval, a refresh, and unsubscribing.
- **Edit.** Run `spec tests/browser/subscriptions.spec.ts tests/browser/screens.spec.ts -g "sets a custom name and description|renames and unsubscribes|with Save changes after the Description"`. All pass.
- **Phone.** Run `spec tests/browser/subscriptions.spec.ts -g "keeps the whole Cadence selectable|leaves the way back from a Feed|fits its options, its actions and its Cadence"`. All pass, the last at 320px.
- **Loading.** Run `spec tests/browser/loading.spec.ts -g "lands each screen"`. Both widths pass, including the Feed with both reads held.
- **Proof.** Look at `feed/d1180/feed.png` and `feed/p320/feed.png` for the Cadence inside the screen.

## Gotchas

- The Feed loads in two reads, the Feed and its Feed Items, and either can answer first. The loading spec releases both together, so check each order by hand when the placeholder changes.
- The `worst` dataset's Feed has a description. A Feed without one is a line shorter, and its placeholder still draws the line.
- The search line on this screen says Search this Feed; see [Search results](./search-results.md) for the scoped search itself.
