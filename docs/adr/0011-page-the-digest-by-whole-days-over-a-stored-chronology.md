# Page the Digest by whole days over a stored chronology

An offset shifts as polling adds Feed Items. A cursor inside a day splits Feed groups and makes counts misleading. The Digest and an opened Feed page by whole days in the installation timezone (ADR 0014). We accept a large page on a busy day. An opened Feed once returned everything on the reasoning that Retention bounds it. Ninety days of a busy Feed is about two thousand Feed Items, and the page opened more slowly with each one (October 2026). The Library uses save time instead. Stories returns the entire window because paging could split a Story. The Feeds list comes whole because the User's curation bounds it.

The Digest had filters for Rhythm and Feed. Folding a busy Feed and counting each Feed's items in a day replaced them.

The [chronology](../../tests/server/persistence/feed-item-chronology.test.ts) depends on the Feed Item's own dates. A future date judged against a moving clock could make the item jump across a page boundary. A scheduled announcement too far ahead stays where it arrived.

A Feed that records only the day writes midnight UTC, so treat exact midnight as a Release Date. Placing it at noon keeps most timezones on the intended day. This sacrifices the time of a post genuinely published at midnight and can still shift the day in a timezone more than eleven hours from UTC.
