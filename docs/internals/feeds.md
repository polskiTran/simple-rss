# Feeds

## Subscribing

- A Feed added by hand is checked before it is recorded, because the User can correct the address at once. There is no "Subscribe anyway". An address the server cannot reach rarely starts answering, and a retry covers an outage.
- An OPML Import records Subscriptions first and lets polling check them. Checking 136 Feeds inside one import kept the request open for minutes.
- Subscribing retrieves the Feed again after the preview. Trusting the preview would need a server cache or Feed Items sent by the client.
- When two addresses turn out to be one Feed, they are merged by moving the addresses and deleting only the duplicate Subscription. Its Feed Items stay for Retention to judge, so no save is lost.

## Polling

- Each Subscription stores its next due time, so catching up after a restart is an ordinary poll. A queue or an outside scheduler would add a service to run.
- A failing Feed is never unsubscribed. It is asked less often, down to once a day.

## Feed Items

A Feed Item is known by its publisher's ID, then its link, then a fingerprint of its title and publication time. This is hard to change once stored. The fingerprint leaves out the summary because publishers often correct it, and each correction would become a new Feed Item separated from its save. Without an ID or a link, a corrected title still does that.

## Dates

- A Feed that records only the day writes midnight UTC, so exact midnight counts as a Release Date and is placed at noon. A post really published at midnight loses its time. The day is still one too late in timezones more than eleven hours ahead of UTC, such as New Zealand.
- A future date is judged against when the Feed Item arrived. Judged against the clock, it would move between pages of the Digest.
- The server assigns days in the installation timezone. A phone and a laptop in different timezones would otherwise show different Digests.

## Untrusted content

- A Feed or an OPML file that declares a document type or an entity is refused before the parser runs. The cost is that RSS 0.91 files with their document type are refused. fast-xml-parser 5.12.2 has its own limits on entities, so this could be relaxed.
- Each [body](../../src/server/ingestion/feed-content.ts) has limits as well as the whole Feed. A table with 9,000 rows took 410 ms to convert without the row limit and 20 to 60 ms with it (30 December 2026). A body past its table, nesting or node limit ends there and is marked as shortened.
- [Markdown](../../src/server/markdown/markdown-policy.ts) is rebuilt from the constructs we name. Removing known-bad ones would let through any we had not thought of.
