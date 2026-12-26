# simple-rss

An opinionated, opensource RSS reader: one pnpm package, one Docker image, one SQLite file. `README.md` has the philosophy; `docs/ARCHITECTURE.md` the accepted design.

## Project map

- `src/server/` — the whole service: Hono API plus in-process scheduler, one folder per domain area (`auth/`, `digest/`, `export/`, `http/`, `images/`, `ingestion/`, `library/`, `markdown/`, `persistence/`, `reader/`, `retention/`, `search/`, `subscriptions/`, `upstream/`), with startup, config, CLI and logging directly in `src/server/`.
- `src/client/` — the React/Vite UI.
- `src/shared/api.ts` — the Zod contract both sides import. Any API change starts here.
- `tests/server/` (node), `tests/client/` (jsdom), `tests/browser/` (Playwright), `tests/smoke/` (container), `tests/support/` (the service harness), `tests/fixtures/` (Feed, OPML and client data).

pnpm only, Node ≥ 22.

<important if="you need to run commands to build, run, test, or typecheck">

| Command | What it does |
|---|---|
| `pnpm dev` | Server + client together |
| `pnpm dev:server` / `pnpm dev:client` | Either half alone |
| `pnpm build` | Build client then server (`build:client`, `build:server`) |
| `pnpm start` | Run the built server from `dist/` |
| `pnpm lint` | `biome check --error-on-warnings .` (formatting and the import boundaries, `biome.jsonc`), then oxlint with the anti-slop rules (`oxlint.config.mjs`), then the comment ratchet (`comments:check`), then the docs reference check (`docs:check`), then the test recipe check (`recipes:check`); a warning fails it |
| `pnpm comments:list [path...]` / `pnpm comments:lock` | List the comments the ratchet counts / lower `tools/comments/baseline.json` after deleting some |
| `pnpm docs:check` | Fail on a backticked path in any tracked Markdown that names no file, a `` `path` `Name` `` pair whose file lacks the name, or a relative link to nothing |
| `pnpm recipes:check` | Fail on a `spec` or `unit` recipe in the `verify-simple-rss` feature map that names no test, or a feature without a journey |
| `pnpm format` | `biome format --write .` |
| `pnpm typecheck` | `tsc --noEmit` over `tsconfig.json` (the app and tests), `tsconfig.server.json` (the server build) and the vendored anti-slop plugin's own `tsconfig.json` |
| `pnpm test` / `pnpm test:watch` | Vitest — both projects: `tests/server/` in node, `tests/client/` in jsdom |
| `pnpm test:browser` | Builds the client, runs Playwright in real Chromium |
| `pnpm test:smoke` | Container smoke tests (needs Docker) |
| `pnpm cli` | The server CLI entrypoint |
</important>

<important if="you are about to call any piece of work done">

`pnpm lint && pnpm typecheck && pnpm test` is the default loop. Add `pnpm test:browser` when client-visible behavior changes; `pnpm test:smoke` only when `Dockerfile` or container behavior changes.
</important>

<important if="you are writing or modifying server tests">

Server tests run the real service against a temporary SQLite via `tests/support/service-harness.ts` — manual clock, upstream fixtures, injected `Retrieval`. Write new tests through the harness rather than mocking internals.

A server test lives in `tests/server/<folder>/`, named for the `src/server/` folder whose behavior it pins, whether it drives the harness or the module directly. Only tests that span folders — startup, lifecycle, the architecture walk — sit at the `tests/server/` root.
</important>

<important if="you are designing a feature, changing behavior, or touching an area covered by an ADR">

ADRs in `docs/adr/` are binding: read the ones touching your area before designing. If your work contradicts one, surface it rather than silently overriding.

An ADR states the decision as it stands (ADR 0040). When your change alters a decision, rewrite its ADR to say what is now true; when it reverses one, delete the ADR. Never append an amendment paragraph or a superseded notice: `git log` keeps the history.

Write a new ADR only when the decision is hard to reverse, surprising without context, and the result of a real trade-off with an alternative you can name. A browser quirk, an odd CSS value or a motion technique is none of these: pin it with a test that fails without it. A list of such corrections is not an ADR, and neither is a choice between visual variants you could restyle in an afternoon.
</important>

<important if="you are making an outbound HTTP request — feed polling, Reader extraction, image proxy, or any new fetch">

All outbound HTTP goes through the hardened `Retrieval` module in `src/server/upstream/` (ADR 0005). Callers state an operation; they never touch the raw adapter. `pnpm lint` enforces this: raw `fetch` and `undici` are refused under `src/server/`.
</important>

<important if="you are adding an import under `src/server/`, or suppressing a lint rule">

Three boundaries hold the server's folder graph. Each is owned by exactly one mechanism, so it fails where you can see it — none of them rely on review:

- **Nothing under `src/server/` imports `src/server/http/`.** `http/` consumes the domain, never the reverse; `app.ts` is the one composition point and is exempt. Biome refuses the rest.
- **Nothing under `src/server/` calls raw `fetch` or imports `undici`** — ADR 0005, above. Biome again.
- **The folder graph stays acyclic, and `upstream/` imports no other server folder.** `tests/server/architecture.test.ts` walks it.

Two things that test cannot see. Root-level modules (anything directly in `src/server/`) are not nodes in the graph, so a cycle through one of them passes — when two modules need a shared interface, declare it where it is *consumed* rather than where it is built. And the scan reads text, so a type-only back-edge fails the test: that is deliberate, since a cycle a person has to trace is a cycle whether or not it survives to runtime.

Suppress a rule only with its reason attached. Every `biome-ignore` in the repo names why, and every rule turned off in `biome.jsonc` carries its reason on the line above it; a new `overrides` entry does the same. Note that an override *replaces* a rule rather than merging into it — restate what you still want.
</important>

<important if="you are writing a type assertion, or an anti-slop rule fails">

`pnpm lint` also runs oxlint with the anti-slop plugin vendored in `tools/oxlint/anti-slop/`; `oxlint.config.mjs` picks its rules. Under `src/`, every `as` other than `as const` needs a `// SAFETY:` comment before it or its statement, naming the invariant TypeScript cannot see. A file that must break a rule gets an `overrides` entry in `oxlint.config.mjs` with its reason above it — there are no inline disables.
</important>

<important if="you are naming things in code, tests, issues, or commit messages">

Use `CONTEXT.md` terms verbatim — each entry lists the synonyms to avoid. `CONTEXT.md` and `docs/adr/` are the single domain context; see `docs/agents/domain.md`.
</important>

<important if="you are building or restyling UI">

There is no prose spec of the interface, on purpose (ADR 0040): code and tests are the spec, and ADR 0033 says why the system is shaped as it is. Do not write one. Read these instead:

- **What to build from:** `src/client/ui/index.ts` and each primitive's props. Screens compose only these. A screen that needs something they cannot draw needs a new primitive in `src/client/ui/` first.
- **Values:** `src/client/ui/tokens.css`, and `src/client/ui/cell.css` for the action cell. Never a literal.
- **Rules:** the test names in `tests/client/design-foundation.test.ts`, `tests/client/ui-types.test.tsx` and `tests/browser/design-invariants.spec.ts`. A new rule lands as a test there; a rule you must break changes its test and the ADR that owns it.
- **What a screen does:** the screen in `src/client/screens/` and its tests. A screen's options and actions are its `<ActionCell>` (ADR 0037).
- **What it looks like:** render it with the `verify-simple-rss` skill and look.

A design question gets a throwaway prototype outside the repo, never a committed one.
</important>

<important if="you need to see the client in a browser, screenshot it, or check how a screen renders">

Use the `verify-simple-rss` skill, not a browser on the host or `pnpm dev`. It serves the client against the dev mock on `127.0.0.1:5199` with Playwright's own Chromium, so it needs no sign-in, no database and no published port. To drive the real server instead, its `live` command starts one on `127.0.0.1:5198` with a temporary database, signed in. Never drive 5173 or 8080: those are the developer's `pnpm dev`, with their real Feeds and session. On a fresh machine, run `pnpm exec playwright install --with-deps chromium` once first.
</important>

<important if="you are about to write a code comment, or `comments:check` fails">

Code comments are banned. Say it in a name, a type, or a test: a browser quirk or an arbitrary number gets a test that fails without it. Only a decision that meets the ADR bar above goes in `docs/adr/`. File an issue for code that needs a comment to excuse it. Exempt: `// SAFETY:` before an `as`, `biome-ignore <reason>`, `@ts-expect-error`, and the suppression reasons in `biome.jsonc` and `oxlint.config.mjs`.

`tools/comments/baseline.json` holds the comments that predate the ban, as comment lines per file. `pnpm lint` fails when a file goes over its count, and when it goes under until `pnpm comments:lock` records the lower number. Never raise a count. To burn the baseline down, use the `delete-comment` skill.
</important>

<important if="you are writing docs/ prose">

Docs describe current behavior. When behavior changes, update them in the same commit. Point at code rather than restating it: `pnpm docs:check` keeps every pointer resolvable, and nothing keeps a restatement true.
</important>

<important if="you are filing, reading, labeling, or closing an issue">

Issues live in GitHub Issues on `polskiTran/simple-rss`, via the `gh` CLI — see `docs/agents/issue-tracker.md`. The five canonical triage roles are used verbatim as label strings; see `docs/agents/triage-labels.md`.
</important>
