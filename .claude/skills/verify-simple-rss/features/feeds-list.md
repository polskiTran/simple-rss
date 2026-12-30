# Feeds list

- Choose Feeds in the top bar.
- From an empty Digest, choose Add a Feed.

## Checks

- **Journey** `verify journey --feature feeds-list`
- **Render** `verify sweep --tag feeds --screens feeds`
- **Rows and groups** `unit tests/client/feeds.test.tsx -t "groups Subscriptions by Rhythm"`
- **Add a Feed** `spec tests/browser/subscriptions.spec.ts -g "subscribes to the Feed chosen"`
- **The address line** `unit tests/client/feeds.test.tsx -t "Add a Feed"`
- **Availability and Import** `unit tests/client/feeds.test.tsx -t "Feed Availability|OPML import"`
- **Failed load** `verify sweep --tag feeds-failed --screens feeds --reads failed` then `unit tests/client/feeds.test.tsx -t "a Feeds list that does not load"`

## Watch for

Use a temporary installation for writes and Retry. The mock shows Add a Feed and Import at rest. For the Cadence grid see [Feed](feed.md).
