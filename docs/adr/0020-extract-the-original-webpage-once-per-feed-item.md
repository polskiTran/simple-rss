# Share one Reader worker with Gists

Decided in December 2026, when Gists began reading Original webpages.

Reader View and Gists extract pages in one worker. Reader work goes first, and a Gist is stopped after one second. The Reader needs an answer within 4.5 seconds. Nobody waits for a Gist, and it can still use what the Feed supplied.

## Evidence

One second extracted about 400 KB of plain article HTML on the development machine. A reader who arrives behind a Gist waited at most that second, about 0.3 seconds for a new worker and 0.1 to 0.4 seconds to extract an ordinary page. That left over 2.5 seconds for the publisher.

## Rejected

- **A second worker.** It would remove the limit but keep another copy of Defuddle and linkedom in memory for work nobody waits on.
- **Stopping a Gist when a reader arrives.** A page that hangs would still need a limit.
- **Fetching a Gist's page through the Reader's service.** It would share one fetch, but a page that failed for a Gist would then count toward the cooldown of a reader who opens it.
- **Storing the extracted page in the database.** Original webpages are deliberately not kept (ADR 0009). The cost is that a retried Gist fetches its page again.

## Revisit when

Gists often lose their page to the limit (`reader.gist_extraction_overran` in the logs), or the Reader budget changes.
