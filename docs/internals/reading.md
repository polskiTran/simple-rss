# Reading

## Digest and lists

- The Digest and an opened Feed page by whole days. An offset shifts as Feed Items arrive, and a cursor inside a day splits Feed groups. A busy day can make a large page.
- An opened Feed used to return everything. Ninety days of a busy Feed is about 2,000 Feed Items, and it opened more slowly with each one (October 2026).
- Stories returns its whole window, because paging could split a Story.

## Search

- The search line is only words. `OR`, `NOT` and column filters were given up so that typing `or` or `title:` cannot fail as syntax.
- Results blend match quality with recency. Date order alone would make Search a filter. Match quality alone ties, because Feeds repeat titles such as "release notes".
- The blended order has no stable cursor, so Search returns a limited number of Feed Items and has no pages.
- Saved Feed Items get no boost. Each result already shows whether it is saved.

## Reader View

- Original webpages are not stored, so Search leaves them out and a retried Gist fetches its page again.
- Gists share the Reader's worker instead of having their own, which would keep a second copy of Defuddle and linkedom in memory. Reader work goes first and a Gist is stopped after one second. In December 2026 that was enough for about 400 KB of article HTML and left a reader over 2.5 seconds of the 4.5-second budget for the publisher. Reconsider this if `reader.gist_extraction_overran` is common in the logs.
- A Gist's failed page does not count toward the Reader's cooldown, so the two do not share a fetch.
- Import `streamdown/core`. The full entry adds an HTML parser of about 170 kB (August 2026), and the server already excludes raw HTML.
- Reader View avoids `React.lazy` for a Markdown renderer that has already loaded. With it the first article took about 300 ms instead of 90 and showed a placeholder (30 December 2026).

## Navigation

- A new screen appears before its data. Holding the old one, even for at most 400 ms, made a click seem to do nothing. Stepping between Feed Items is the exception: the current one stays until the next answers.
- The link out of a screen does not name the previous screen, because that made it read as a place to go.
- [A read](../../src/client/use-resource.ts) is replaced when its request key changes. An input missing from the key leaves old results on screen.
- Stories keeps only a visit number in the history entry. Its answer can hold 500 entries, and the browser cannot rewrite an entry it has left.
