# Simple RSS Architecture

> Status: accepted design; the implementation follows this document.

Simple RSS is a calm, single-user RSS reader distributed as a portable Docker image. Railway is the first documented deployment target, but provider-specific behavior stays outside the application core.

The canonical domain vocabulary is defined in [`CONTEXT.md`](../CONTEXT.md). Hard-to-reverse decisions are recorded in [`docs/adr`](./adr/).

## Goals

- Let one User use the same reader from phone and laptop browsers.
- Poll RSS and Atom Feeds reliably in the background.
- Keep Subscriptions, Feed Item metadata and Feed Content, Library membership, and preferences authoritative on the server.
- Remain inexpensive and straightforward to self-host.
- Prefer calm chronology over inbox and engagement mechanics.
- Keep stored data portable.

## System shape

```text
┌──────────────────────────┐
│ Modern browser           │
│ React/Vite responsive UI │
└─────────────┬────────────┘
              │ same-origin HTTPS + JSON
┌─────────────▼──────────────────────────────────────┐
│ One Simple RSS service                            │
│                                                   │
│ Hono API             In-process scheduler         │
│ Authentication       Feed ingestion               │
│ Reader extraction    Image proxy                  │
│ Static assets        Search and export            │
└─────────────┬──────────────────────────────────────┘
              │
┌─────────────▼────────────┐
│ SQLite in WAL mode       │
│ /app/data                │
│ Railway volume           │
└──────────────────────────┘
```

There is one process, one service replica, and one persistent volume. The HTTP server and scheduler share the same database module. Persisted due times allow polling to catch up after restarts or deployments.

## Deployment

The supported Railway shape — the template's settings, the volume, and the first claim — is in [`docs/DEPLOYMENT.md`](./DEPLOYMENT.md#railway).

### Portability

Releases publish versioned public Docker images. The image:

- Runs on `linux/amd64`
- Accepts the platform-provided HTTP port
- Stores all durable files below `/app/data`
- Writes structured logs to stdout
- Shuts down gracefully
- Does not depend on Railway APIs for normal operation

Installations never follow a mutable `latest` tag automatically. The User deliberately selects a new version and takes a backup before upgrading.

### Single-instance consequences

SQLite and the mounted volume deliberately constrain the application to one replica. Deployments have a short downtime while the volume moves from the old container to the new one. This is acceptable for a personal reader.

A future requirement for concurrent replicas, separate worker services, or high availability would trigger a database and deployment redesign rather than adding ad hoc SQLite replication to v1.

## Technology stack

- **Language:** TypeScript
- **Package management:** pnpm, one package
- **Client:** React and Vite
- **HTTP server:** Hono on Node
- **Validation:** shared Zod schemas at API boundaries
- **UI foundation:** Base UI for interactive behavior, Tailwind CSS, and application-owned semantic classes and design tokens
- **Database:** SQLite through `better-sqlite3` and Drizzle
- **Search:** SQLite FTS5
- **Reader extraction:** Defuddle on the server

Next.js is intentionally absent. The private client does not need SSR, SEO, React Server Components, or framework-managed caching. Vite produces static assets that the same Hono process serves alongside `/api` routes.

The interface uses no visually prescriptive component suite. Interactive behavior — buttons, toggles, toggle groups and the action cell's dialog — comes from Base UI, which ships no CSS; styling is the client's own `x-` classes keyed on the library's `data-*` state (ADR 0008). Elements the platform already does well stay native, such as the top bar's links and the Timezone `<select>`. Typography, spacing, colour, density and motion are owned entirely by Simple RSS: one ledger interface whose rules are held by tests (ADR 0033), specified in code rather than prose (ADR 0040).

## Application boundaries

The single package should still expose clear modules rather than mixing concerns:

- **Client:** views, interactions, browser caching, and same-origin API calls
- **HTTP:** routing, cookies, request validation, rate limiting, and response policy
- **Authentication:** setup, credentials, sessions, and emergency reset
- **Subscriptions:** Feed lifecycle and preferences, with writes split by who causes them — `SubscriptionService` writes the User's Subscription changes (subscribe, OPML, unsubscribe, preferences), and `FeedPoll` writes everything a poll earns (the Feed Window, a merge the retrieval reveals, and Feed Availability) in one transaction per poll; the Feed Availability rule itself is the pure `settle` in `feed-availability.ts`
- **Retrieval:** the one hardened boundary every outbound request passes through — destination and redirect validation, deadlines, decoded-size ceilings, and retrieval budgets. It has one operation for each purpose: polling a Feed, the Add feed preview, the Reader, images, and, for Gists and sorting, background web pages, model requests to OpenRouter, and checks of an OpenRouter key and model. Its limits on how many run at once are in `src/server/upstream/retrieval.ts` `RETRIEVAL_PROFILES`
- **Ingestion:** parsing, normalization, identity, and polling state
- **Digest:** chronology and date grouping
- **Library:** saved membership and retention protection
- **Reader:** safe page retrieval, Defuddle conversion, sanitization, and retry
- **Media:** Feed and Reader image proxying
- **Search:** FTS indexing and queries
- **Stories:** the OpenRouter key and model, checked before they are saved; which Feed Items of the last 36 hours are copies of one another; the background loop that writes a Gist for each entry and sorts them into Topics and Stories; and the page that shows them
- **Persistence:** connection usership, transactions, migrations, and backups
- **Operations:** scheduler, health checks, logs, cleanup, and exports

These are source-code boundaries, not separate packages or services — and the ones the folder tree can express are enforced rather than remembered. `biome.jsonc` refuses the imports a path can identify: nothing but `app.ts` reaching into `http/`, and no raw `fetch` or `undici` under `src/server/`. `tests/server/architecture.test.ts` walks the folder graph for what a path cannot see — import cycles, and `upstream/` depending on any other server folder. Root-level modules are not nodes in that graph, so the composition root can import freely in one direction and a shared interface belongs where it is consumed.

`src/server/service.ts` is the composition root and the only startup module: `startService` builds every domain service once, inside a single `try`/`catch`, then listens. A startup failure — the database won't open, migrations fail, or any service fails to build — is handed to `createApp` as a reason rather than thrown, so the process stays up and `/health/live` stays green while `/health/ready` answers 503 with that reason. On success the built instances, scheduler included, are bundled into one `Services` value and handed to `createApp` (`src/server/app.ts`), which branches on that bundle exactly once, at construction: with services, every route module is wired with real instances; without them, all of `/api` answers 503 and no route has to ask again. A domain service is either fully constructed or the installation is not serving `/api`.

## Persistence model

The initial relational model contains:

| Record | Responsibility |
|---|---|
| `installation_settings` | Singleton timezone and installation preferences |
| `model_access` | One row holding the OpenRouter key in plain text, the model ID, and the reasoning efforts for Gists and for sorting. No row means no key is set |
| `user_auth` | Singleton setup state and Argon2id password verifier |
| `sessions` | Hashed opaque session tokens and expiry state |
| `feeds` | External Feed identity, URL, metadata, and retrieval validators |
| `subscriptions` | Active relationship, Polling Interval, reading-source preference, due time, and availability state |
| `feed_items` | Normalized metadata, durable Feed Content, and observation timestamps |
| `gists` | For a Feed Item, the outcome of its last Gist attempt (`written`, `none` or `failed`), its time, and the text when one was written. Deleted with the Feed Item |
| `topics` | The Topics of the current arrangement, each name unique ignoring case. IDs are never reused, so they give the order Topics were created in |
| `stories` | A Story's Topic, and its sentence when it has one |
| `story_placements` | The Story a Feed Item is in. The Feed Item is the key, so an entry cannot be in two. Deleted with the Feed Item |
| `story_sorting` | One row: when Stories was last opened, when the last successful sort was sent and answered, the time before which no sort may run, and the failures the page shows |
| `library_items` | Saved membership and saved time |
| FTS virtual tables | Rebuildable search indexes |
| migration metadata | Applied schema versions |
| `write_probe` | One row rewritten by the readiness check to prove the volume still accepts writes |

There are no account, tenant, role, or registration tables.

### SQLite rules

- Enable WAL journal mode.
- Configure a busy timeout.
- Keep write transactions short.
- Use parameterized queries exclusively.
- Run explicit, versioned migrations before the server becomes ready.
- Keep FTS indexes rebuildable from canonical tables.
- Do not run multiple Node workers or service replicas against the volume.

Railway mounts the volume only at runtime, so migrations run during application startup rather than as a Railway pre-deploy command. A migration failure keeps readiness closed.

## Feed lifecycle

### Adding a Subscription

Adding a Feed by hand is checked before it is recorded (ADR 0012). The preview (`POST /api/subscriptions/preview`) retrieves the entered address and records nothing: a Feed — whatever content type serves it — is summarised with its title, 30-day Cadence, today and the day of its newest Feed Item, and its five newest Feed Items each with its day, all as installation-timezone day keys (ADR 0014); a web page is read for its Declared Feeds (`<link rel="alternate">` typed RSS or Atom), the first five of which are each retrieved once as Feeds and summarised in page order. Subscribing (`POST /api/subscriptions`) retrieves the chosen Feed again within the request, and only an RSS or Atom answer records the Feed and Subscription, ingests the Feed Window and settles Feed Availability, all in one transaction; anything else is refused with its reason and writes nothing. An address whose redirects end at a subscribed Feed answers as a duplicate.

OPML Import records each listed Subscription without contacting the Feed (ADR 0007). The server validates the URL shape, deduplicates against known Feed URLs, and creates the Feed and Subscription transactionally; the Subscription starts unchecked and immediately due, and the request nudges the scheduler awake. The first retrieval is an ordinary poll: it confirms RSS or Atom content, corrects the Feed's title and resolved URL, and ingests the current Feed Window. A first retrieval that reveals an already-subscribed Feed behind a different URL quietly merges the later Subscription into it. Neither import nor polling reads web pages, so a page URL that reaches the scheduler fails as unsupported content.

The entered URL is preserved while a validated resolved URL may be recorded for subsequent retrievals. One OPML import records at most 500 Feeds; a wake that finds a full due batch drains the next batch at once, so an import's first checks finish at the pace of the retrieval budgets rather than one batch per minute.

### Feed retrieval limits

- HTTP and HTTPS only
- Ten seconds to answer, counted across resolution, connection, and every redirect hop
- Sixty further seconds for the answer to finish arriving, reported separately from a publisher that never answered
- Five redirects at most
- Twenty MiB decoded Feed body
- Redirect destinations revalidated independently
- No credentials, localhost, private/reserved destinations, or self-reference. Outside production, `ALLOW_RESERVED_FETCH_DESTINATIONS=true` may allow the 198.18.0.0/15 benchmarking range and nothing else. Production ignores that variable.
- No forwarding of browser credentials or cookies

### Polling

The scheduler wakes once per minute and queries indexed `next_poll_at` values. Accepted Polling Interval presets are 30 minutes, 1 hour, 2 hours, 6 hours, 12 hours, and daily; the default is 2 hours.

Polling uses:

- A bounded batch and concurrency cap
- Per-Feed overlap protection
- Deterministic jitter to avoid synchronized bursts
- Conditional requests with ETag and Last-Modified
- Persisted attempt, success, failure, and next-due state
- Exponential failure backoff capped at 24 hours
- Startup catch-up after downtime

Manual refresh is authenticated, rate-limited, and coalesced with an existing poll. It does not change the Polling Interval.

Three consecutive failures surface calm Feed Availability information. Failures never unsubscribe a Feed automatically.

### Feed Item identity and updates

Feed Items deduplicate only within their Feed using a unique `(feed_id, dedupe_key)` constraint. Identity prefers RSS GUID or Atom ID, falls back to a normalized link, and finally to a deterministic content fingerprint. The same link appearing in different Feeds remains separate.

When an identified item reappears, title, link, plain-text summary, Feed Content, image URL, and corrected publication time may update. Identity, first-seen time, and Library membership remain stable.

Feed-provided summaries remain safe plain text for previews and search. Successful Feed document ingestion also stores separate sanitized Markdown as Feed Content, preferring usable RSS content:encoded or Atom content, then description/summary. A separate publisher summary stays distinct; when one field supplies both, normalization is shared. Ingestion also judges whether the summary only repeats the opening of the Feed Content, the case for a Feed that sends one field, a summary cut from the body, or a publisher excerpt, and stores the answer with the Feed Item (`ingestion/summary-repeats.ts` `summaryRepeatsFeedContent`). Every listed Feed Item carries it, so the Reader leaves such a summary out from its first frame while lists keep it as a preview. Feed Items stored before the judgement existed are judged once at startup, after migrations (`judgeStoredSummaries`). Atom text is literal, HTML entities are decoded at their own layer, and XHTML retains child structure. External Atom content references are not fetched. Links and inline image destinations resolve against declared XML bases and Feed Item/Feed context before that context is discarded. A safe image alone is renderable Feed Content, even without alternative text; rejected images alone do not make a preferred field usable.

Feed Content shares the Reader Markdown policy in the acyclic server markdown/ boundary, which imports no other server domain. It contains text structure, HTTP(S) links, and durable HTTP(S) image destinations without URL credentials, never ingestion-time signed proxy paths. No image is retrieved during ingestion or to determine renderability; Retrieval validates the destination, DNS answers and every redirect when the User's browser later requests the signed proxy. Each stored body is at most 256 KiB of UTF-8, cut through the AST to a readable, structurally closed prefix, with a durable application-truncation flag. Image destinations remain whole while oversized alternative text and titles can be shortened. Per-body input, node, depth and table limits also bound conversion work; these limits set the same flag. The plain-text summary remains capped independently at 20,000 characters.

The additive migration leaves existing metadata, identity, first-seen time and Library membership alone. Older records have no Feed Content until future successful Feed document ingestion: no migration fetch, forced backfill, validator reset or content invented from a 304. Feed Content follows its Feed Item through Retention, Library protection, restart and SQLite backup/restore; leaving the Feed Window alone does not delete it.

### Chronology

Timestamps are stored in UTC. One installation timezone, detected during setup and editable later, defines Digest calendar groups across devices.

Items order by a valid publication time and fall back to first-seen time. A Release Date, a publication time of exactly midnight UTC, names only a day; the item is placed at noon UTC on it and shows no time. A publication time more than a day past the item's first sighting is implausible and uses first-seen ordering; the rule never reads the clock, so an item's place is stored with it and does not move. The Digest groups items under Today, Yesterday, and then calendar dates, with no read/unread partition. The server places every day in the installation timezone and sends its key; the client alone words it (`src/client/day-names.ts`).

### Retention and unsubscribe

An unsaved Feed Item becomes eligible for pruning 90 days after it was last observed in a Feed Window. Items in a slow-moving Feed therefore remain retained while the Feed continues exposing them. Library items are never pruned by this policy.

Unsubscribing immediately removes the Feed from the Digest and stops polling. Unsaved items are deleted during cleanup; Library items and the minimum Feed attribution they need remain.

## Library and search

Library membership is explicit and independent of reading or Reader View success. Saving and unsaving are authenticated server mutations.

SQLite FTS5 indexes Feed titles, item titles, and normalized summaries. Search covers retained Feed Items and Library items, ranked by match quality blended with recency (ADR 0009), scoped by the screen the search line was invoked from, and may open with matching Subscriptions to jump to. FTS data is derived and excluded from portable exports.

## Reader View

Reader View requests stored metadata, the Subscription's reading-source preference, and Feed Content by Feed Item ID. Existing and new Subscriptions default to Original webpage. Feed Content mode displays any renderable stored Feed Content immediately and does not request the original webpage; short text, image-only bodies, read-more wording, and application truncation never imply incompleteness. When Feed Content is unavailable, it falls back once to Original webpage extraction if the Feed Item has a stored link. Original webpage mode displays available Feed Content while extraction is pending and after terminal failure. Neither fallback mutates the Subscription preference, and the User may override the source for the current view without persisting that choice.

The header names the body actually displayed and estimates reading time from that body; application-shortened Feed Content carries a notice. Preparing the Feed Item response signs its stored inline image destinations with fresh two-day capabilities. These responses use `Cache-Control: no-store`, so reopening stored Feed Content after signature expiry or a service restart yields usable image paths without re-ingestion or an original-webpage request to refresh them. Signing adds delivery overhead beyond the durable 256 KiB bound; the shared response contract accepts that expansion.

Original-webpage extraction is generated only when selected or used as the missing-content fallback:

1. The client requests a Feed Item by ID, never an arbitrary URL.
2. The server retrieves the stored original link through the hardened retrieval boundary.
3. The response must be HTML and no larger than five MiB decoded.
4. The retrieved bytes transfer to one reusable, service-owned worker, where Defuddle produces temporary Markdown off the main JavaScript thread.
5. A directly declared Markdown parser builds an AST; the Reader policy reconstructs only its accepted dialect.
6. Links and images resolve against Retrieval's final page URL; links keep only HTTP(S) destinations, while images keep only HTTP(S) targets rewritten as short-lived signed proxy paths.
7. Markdown is returned with `Cache-Control: private, max-age=86400`.

Allowed output includes headings, paragraphs, emphasis, lists, block quotes, thematic breaks, HTTP(S) links, signed Reader images, inline and fenced code, tables, and supported math. Rejected links keep their readable child content. Scripts, styles, forms, iframes, embedded media, event handlers, unsupported Markdown nodes, and raw HTML are omitted.

The client renders that Markdown with Streamdown in static mode, with KaTeX and Shiki support. Streamdown's sanitize and link-hardening stages remain in place; its raw-HTML stage is explicitly excluded and stubbed out at the bundler. Reader-specific link and image components repeat destination validation, safe opener behavior, signed-image-route enforcement, lazy loading, and alternative-text fallback at the final DOM boundary.

Original-webpage HTML and extracted Markdown are never written to SQLite; only Feed-derived Markdown is durable. Extraction failures preserve the Feed Item and its Feed Content, with stored summary/metadata when Feed Content is absent, an **Open original** action when linked, and a rate-limited **Retry parsing** action. When neither source is available, there is no fallback loop. Failed extraction responses are not cached.

One 4.5-second server budget bounds the answer to each Reader request — steps 2–6, from before capacity queueing through the Markdown policy — keeping the interactive path inside the User's five-second boundary. It does not bound the work. At expiry the request is answered with an uncached `504 article_deadline_exceeded` naming the stage still underway — `publisher` while waiting on the original page, `parsing` once its bytes arrived — while the extraction detaches and keeps running inside Retrieval's own limits. A finished detached extraction is stashed in memory for sixty seconds; no original-webpage extraction reaches SQLite. The client answers a deadline by quietly refetching — twice, two seconds apart, saying which stage it is waiting on — and typically renders the article by joining the still-running work or collecting the stash; the manual retry is the terminal fallback. A deadline answer never counts against the retry allowance; a detached retrieval that then fails terminally counts once. The client's longer request deadline is only a defensive ceiling above each response.

The service owns the extraction queue and worker lifecycle. Callers for the same Feed Item share one task; the final caller leaving cancels active or queued work, unless a deadline answer has detached it, in which case it runs to completion for the stash. Cancellation or a worker crash fails only that Reader request. Gist extractions wait behind every Reader task and are ended after one second (ADR 0020). Shutdown stops the scheduler, cancels the Stories loop, drains in-flight requests so an extraction already running finishes inside its own budget, and only then terminates worker tasks and Reader retrievals. Work that outlives the grace period is cut off with the connection.

## Stories

With an OpenRouter key and model set, the service writes a Gist for each entry of the last 36 hours and sorts the entries into Topics and Stories. `GET /api/stories` returns the result. ADR 0041 gives the reasons.

### Gists

An entry is a Feed Item and its copies in other subscribed Feeds (`src/server/stories/entries.ts`). Copies share a link, or a title and the first 200 characters of Feed Content, and copying is transitive. A link that one Feed uses for Feed Items with different titles, such as its homepage, identifies nothing. The Feed Item seen first leads, and the Gist is about it. An entry lasts until its last copy is 36 hours old, and the server looks back 72 hours to find the first.

The Gist is written from the leading Feed Item's Feed Content, or from its summary when there is none. When that is under 500 characters, the Original webpage is fetched and the longer text is used (ADR 0020). The Discussion is never fetched for a Gist, and no image is sent. A Feed Item whose material is shorter than its title gets no request and no Gist.

| Outcome | When | Tried again |
|---|---|---|
| `written` | The model answered with a sentence | Never |
| `none` | There was no material, or the model's answer was empty, over 300 characters, cut off, filtered or malformed | Never |
| `failed` | OpenRouter answered neither request: a network failure, a timeout, an HTTP error, or an error reported inside a 200 | An hour later, while the entry is in the window |

Work this installation stopped itself records nothing, so the next wake takes it up.

A Gist is asked for at OpenRouter's cheaper flex tier. When that request is refused, fails, or takes 30 seconds, the same question is sent once more, at once, at the standard tier. An answer that arrived and could not be used is not asked for again, and neither is one that names an account failure. Each request is logged as `stories.gist_asked`, with its tier, outcome and duration, and the cause and status when there was no answer.

### Sorting

One sort is one request about every entry in the window. `src/server/stories/arrangement.ts` checks the answer, so each entry is placed at most once and the rest stay in Not yet sorted, whatever the model returned. The new arrangement replaces the old one in one transaction, and a Topic without a Story goes. A failed sort changes nothing.

A sort is due at once if nothing was ever sorted and there is an entry. Otherwise it is due when 15 entries have arrived since the last sort was sent, or when one has waited 6 hours. An entry waits from when its leading Feed Item was first seen or from when the last successful sort was sent, whichever is later, so one the model left out waits 6 hours and does not count toward the 15.

No sort runs within an hour of the last attempt, nor within 6 hours of an answer that arrived but could not be used. The attempt is stored before it is sent, so a restart does not shorten the wait. Saving a key or model lifts the wait after a failed attempt, and keeps the hour after a successful one.

### The loop

`src/server/stories/stories-loop.ts` wakes once a minute. It attempts the Gists that are due, newest first, as many at a time as Retrieval allows `model` requests, and then sorts if a sort is due. It is separate from the poll scheduler, so a slow model never delays a poll. Saving a key or model starts a pass at once, and the key and model are read again before each request. Shutdown cancels the loop's requests, page fetches and extractions.

Opening Stories never starts a pass. It is recorded, and when Stories has not been opened for 7 days nothing is sent until it is opened, which lets the next wake carry on. Saving a key or model counts as opening.

### Failures

A refused key, used-up credits or an unavailable model ends the pass, whether a Gist or a sort met it. Nothing is sent for an hour or until a key or model is saved, restarts included.

| `failure` | Comes from | Shown until |
|---|---|---|
| `key-refused`, `out-of-credits`, `model-unavailable` | A Gist or a sort | OpenRouter answers a Gist or a sort, or a key or model is saved |
| `no-answer` | A sort | A sort succeeds, or a key or model is saved |
| `unusable-answer` | A sort whose answer was cut off, unreadable, or placed nothing | The same |

One of the first three is shown before either of the others. A single failed Gist is never shown. Failures are stored, so they survive a restart.

### The page

`GET /api/stories` (`src/server/stories/stories-service.ts`) returns the whole window in one answer, or `unconfigured` without a key. The last sort is given as its day and clock time in the installation's timezone, as an entry's is. It leaves out a Topic or a Story with no entry in the window, and a sentence whose Story is down to one publisher. A publisher is the host of a Feed. Another Feed that holds a copy is named only when its publisher differs from the leading Feed's. Unsubscribing removes a Feed's entries at once, and if it led an entry with copies, the next copy leads a new, unsorted one.

In the client, Stories is a Layout of the Digest (`src/client/screens/stories-layout.tsx`). An open page keeps the answer it loaded, and articles opened from it follow its order (`src/client/screens/held-stories.ts`, ADR 0028).

### Trying it out

`pnpm cli stories:try` writes the missing Gists and runs one sort with the saved key, whatever the timing rules say, then prints the arrangement and the cost OpenRouter reported. It runs the real code on a copy of the database held in memory (`src/server/persistence/snapshot.ts` `inMemoryCopy`), so it changes no row and is safe beside a running server. The copy needs as much memory as the database file. It refuses without a key, or when the database is not at the release's schema version. The requests are real and are charged to the key.

## Image proxy

The image proxy protects the User from direct publisher requests and allows a strict `img-src 'self'` content security policy.

- Primary Feed Item images use an item-ID route.
- Inline images from both reading sources use the authenticated signed Reader route: original-webpage images are signed during extraction, durable Feed Content images when preparing each Feed Item response.
- Signatures expire after two days and use a per-process key. Feed Item responses are uncached; the one-day original-webpage response cache is shorter than signature lifetime. Cached image bytes are not a permanent capability to retrieve a target.
- Arbitrary unsigned target URLs are never accepted.
- The proxy reuses hardened URL and redirect validation.
- Responses stream with a five MiB limit.
- JPEG, PNG, WebP, GIF, and AVIF are accepted; SVG is rejected.
- Source cookies and credentials are never forwarded.
- Successful responses use private browser caching for seven days.
- Authentication, concurrency limits, and rate limits apply.

The proxy performs no resizing or image transformation in v1.

## Authentication and security

### First-run setup

The Railway template supplies a required random setup secret. Before setup completes, only setup and health routes are available. The User presents the setup secret and chooses a password. The server stores an Argon2id verifier and permanently disables setup after successful initialization. Missing setup configuration fails readiness closed.

There is no registration, email recovery, OAuth, role model, or second User.

Only `/health/*` and the exact paths `/api/auth/status`, `/api/auth/setup`, and `/api/auth/session` are reachable without a session. Mounting another route under `/api/auth` does not exempt it. Everything else under `/api` is closed by default — see [ADR 0004](./adr/0004-api-closed-by-default.md) — so an unclaimed installation exposes setup and health behavior and nothing more.

### Sessions

- Opaque random session tokens, 256 bits from the system CSPRNG
- Only `sha256(token)` stored in SQLite, so a copy of the volume grants nothing
- `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` cookies
- Seven-day idle timeout, slid at most once a minute rather than per request
- Thirty-day absolute timeout, fixed at issue and never extended
- Independent sessions for phone and laptop
- Logout invalidates the current session
- Password changes and emergency reset invalidate every session
- Sessions past either deadline are deleted when encountered, and swept at startup

An authenticated User can change the password normally. Emergency recovery uses a CLI command through the Railway shell; it installs a new Argon2id verifier and revokes all sessions.

### Rate limiting

The single service uses local rate limiting and requires no Redis. Every route that checks a secret — sign-in, claiming with the setup secret, and changing the password — goes through the same limiter, so the setup secret is no cheaper to guess than the password.

A client is refused after five failed attempts in 15 minutes, and every attempt costs a progressive delay that doubles from 250 ms to a 2 s cap. Both are sliding windows over recorded failures, so waiting is always sufficient and a successful attempt clears that client.

Installation-wide, past twenty failures in the window **every** attempt pays the maximum delay, and past a hundred every attempt is refused until the oldest of them ages out. The delay alone does not cap the rate: requests wait concurrently, so a caller spreading guesses across addresses — or rotating a forged header on a directly exposed deployment — could otherwise guess without limit. The hundred is the bound on that. It does let someone with twenty addresses keep new sign-ins refused while they keep failing, but existing sessions are untouched by the limiter, so the User's devices stay signed in; delaying a new sign-in is a cheaper failure than unlimited guessing.

Limiter state is in memory. It is not persisted and not exported: losing it costs an attacker nothing they could not get by waiting out the window, and only the User can restart the process.

The client an attempt counts against is the **rightmost** `X-Forwarded-For` entry — the one the nearest proxy appended — falling back to the socket address. Anything further left is caller-supplied, so a forged header can only ever spend the attacker's own budget. `TRUST_PROXY_HEADERS=false` ignores the header entirely for a directly exposed deployment. It defaults to `true` because the documented deployment sits behind a proxy, where ignoring the header would put every client in one budget and let five wrong passwords from anyone refuse the User; left on when exposed directly, the per-client limit is forgeable but the installation-wide limit still holds.

### Web and fetch security

- Same-origin JSON API; no permissive credentialed CORS
- Server-side Zod validation at every request boundary
- Origin checks for state-changing requests: the `Origin` host must equal the request `Host`, and a missing or opaque `Origin` is refused
- Parameterized SQL
- Restrictive CSP and standard security headers
- Render-time output escaping and Reader sanitization
- Fetch destination and redirect validation to reduce SSRF, in one boundary every retrieval passes through — see [ADR 0005](adr/0005-one-hardened-outbound-retrieval-boundary.md)
- Each hop resolved once and its socket pinned to the addresses validation approved, so a name cannot resolve differently for the check and for the socket
- `PUBLIC_ORIGIN` refused as a destination, so the reader cannot be steered into its own API
- An OpenRouter key sent only to `https://openrouter.ai`, with redirects refused
- The stored OpenRouter key returned by no route: Settings reads only its last four characters and the model
- Body, timeout, concurrency, and content-type limits
- No secrets, sessions, Feed summaries, Reader content, Gists, Topic names, Story sentences, request bodies, or full query strings in logs

### What is sent to OpenRouter

The service contacts OpenRouter only when the User saves a key or a model in Settings, and, once both are set, to write Gists and sort entries. It stops when Stories has not been opened for 7 days.

Each save sends two requests, both carrying the key as a bearer token and neither carrying a body:

- `GET /api/v1/key`, which says whether the key is accepted
- `GET /api/v1/model/<model ID>`, which says whether the model exists and can return structured answers, and which reasoning efforts it offers

Nothing is stored unless both pass, and a malformed key or model ID is refused before either is sent. A save without a key checks the stored one again. No Feed Item, Feed or Subscription is sent with a check.

Each Gist is one request, or two when the first is not answered, `POST /api/v1/chat/completions`, with the key as a bearer token. About the User's reading, its body carries only:

- The Feed Item's title
- The title the Feed reports for itself, never a Custom Title
- Up to 4,000 characters of plain text from the Feed Item's Feed Content, its summary, or its Original webpage, and which of the three it is

Each sort is one request to the same address. About the User's reading, its body carries only:

- The title, publisher host and Gist of every entry of the last 36 hours
- The names of the current Topics, how many entries each holds, and which one each entry is in

The rest is the same for every request of its kind: the model ID, the prompt, the answer's schema, the reasoning effort, and the limits. A Gist's first request also asks for the cheaper flex tier. `data_collection: "deny"` asks OpenRouter to use only providers that do not collect the data they are sent. No link, image, Discussion, Subscription list or Library membership is sent. The model's maker receives what OpenRouter does.

The requests are in `src/server/stories/openrouter.ts`. A Gist's material is chosen in `src/server/stories/gist-material.ts`, and what a sort carries in `src/server/stories/sorting.ts`.

## API and client behavior

The client and server communicate through same-origin JSON REST routes under `/api`. Zod schemas and inferred TypeScript types are shared within the package. V1 does not promise a public integration API.

The client is a responsive web application, not a PWA. It has no service worker, install manifest, client database, offline mutations, or synchronization protocol. Ordinary private browser caching is allowed. Network loss produces an explicit unavailable state rather than simulated offline operation.

## Exports and backups

### Portable exports

OPML is the interoperability format for Subscriptions. A versioned JSON export includes:

- Subscriptions, Polling Intervals, and reading-source preferences
- Feed metadata
- Retained Feed Items
- Library membership
- Installation preferences
- Export version

Exports exclude Gists, Topics, Stories, the OpenRouter key and model, password verifiers, setup secrets, sessions, rate-limit state, caches, FTS tables, and migration internals.

### Backups

V1 relies on:

- Railway daily volume backups
- A documented application-consistent SQLite backup command
- OPML and complete JSON export
- Explicit backup-before-upgrade guidance

A volume backup or a SQLite backup is a copy of the whole database, so it contains the OpenRouter key in plain text.

S3/R2 credentials and automated off-platform replication are not installation requirements. Optional off-platform backup automation may be added later. Restore procedures must be documented and tested before the first stable release.

## Operations

### Health

- **Liveness:** the process and event loop can respond.
- **Readiness:** startup migrations completed and SQLite is writable.

Individual Feed, Reader, image, and upstream-network failures do not make the container unhealthy.

### Observability

The service emits structured logs to stdout and exposes Feed Availability in the application. It sends no analytics or telemetry by default. Sensitive values and reading content are never logged.

### Failure behavior

- Restarted scheduler work catches up from persisted due times.
- Feed failures back off and remain visible without automatic removal.
- Reader failures keep Feed Content when available, otherwise summary/metadata and the original link.
- Image failures show a stable visual fallback.
- Migration failure keeps the deployment unready.
- A full or unwritable volume makes readiness fail.

## Verification strategy

The test suites cover:

- Unit tests for identity, chronology, retention, and backoff rules
- Integration tests against real temporary SQLite databases and FTS5
- Fixture-driven RSS and Atom parser tests
- Hardened-fetch tests for redirects, private targets, timeouts, size limits, and MIME mismatches
- Authentication, session, rate-limit, CSRF, and setup-race tests
- Reader sanitization and image-signature tests
- Migration and backup/restore tests
- Browser tests for setup, login, Digest, Subscription, Library, search, and Reader fallback
- Container smoke tests using a mounted persistent directory

Each layer takes only what the one below it cannot prove. The HTTP boundary suite (`pnpm test`) covers behaviour a request can observe; `pnpm test:browser` is reserved for what needs a real browser — cookie attributes, script's inability to read the session, and a foreign origin genuinely failing to act; `pnpm test:smoke` is reserved for what needs the real image and volume.

## V1 acceptance boundary

V1 is complete when a new User can deploy the Railway template, claim it safely, subscribe or import Feeds, receive background updates, browse a chronological Digest, save and search items, use Reader View with safe fallbacks, export portable state, upgrade deliberately, and restore documented backups—all from modern phone and laptop browsers.
