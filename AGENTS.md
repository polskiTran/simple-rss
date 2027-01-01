# Simple RSS

Use pnpm with Node 26+. Start API changes in `src/shared/api.ts`. Use [the glossary](CONTEXT.md) for domain names. The [architecture overview](docs/ARCHITECTURE.md) links to service boundaries and data flows.

Before changing an area, read its page. Each holds the choices, limits and traps its code cannot show.

| Area | Page |
| --- | --- |
| Outbound requests, model capacity | [Retrieval](docs/internals/retrieval.md) |
| Subscribing, polling, parsing Feeds, Markdown, dates | [Feeds](docs/internals/feeds.md) |
| Digest, Search, Reader View, navigation | [Reading](docs/internals/reading.md) |
| Gists, sorting, model costs | [Stories](docs/internals/stories.md) |
| Sign-in, routes, security headers, images | [Access](docs/internals/access.md) |
| Storage, Library, logs, privacy, what we chose not to build | [Architecture](docs/ARCHITECTURE.md) |
| Configuration, startup, health, CLI, backup | [Deployment](docs/DEPLOYMENT.md) |
| How the interface looks and behaves | [Design](DESIGN.md) |

Say so before going against a choice written there. If it changes, correct the page in place. Git keeps the history.

## Documentation

Most changes need no new docs. Add a sentence only when someone without it could plausibly make a costly mistake: a rejected alternative, a measurement with its date and conditions, an outside constraint or an accepted cost. Put it on the page for its area. Do not write ADRs, screen descriptions or lists of components. Length is not a concern, but link to code instead of describing it. When a change touches Markdown, have a fresh agent look for each changed claim in the code, and cut each one the code already shows. Update affected user guidance with the change. For an unexplained constraint, check the history with `git log -S`.

## Server

Use `Retrieval` for all outbound HTTP. Declare a shared interface where it is consumed, not where it is built. The [dependency check](tests/server/architecture.test.ts) counts type imports but cannot see cycles through top-level server files.

Exercise the service through `tests/support/service-harness.ts` with its clock, temporary SQLite and fixture upstreams. An in-memory database hides WAL and restart behaviour. No assertion may depend on the machine's clock or timezone. Nothing enforces this. Mirror the server folder under `tests/server/`. Reserve the root for cross-folder tests.

## Client

[DESIGN.md](DESIGN.md) explains the design choices. Compose screens from `src/client/ui/index.ts`. Check the [design tests](tests/client/design-foundation.test.ts) and [browser invariants](tests/browser/design-invariants.spec.ts) when changing primitives.

Use [verify-simple-rss](.claude/skills/verify-simple-rss/SKILL.md) for screenshots and interaction checks. Share `pnpm dev` for interactive development in the active checkout; in parallel worktrees, either rely on `pnpm test` / `pnpm test:browser` or set distinct `PORT`, `VITE_PORT` and `PUBLIC_ORIGIN` for a separate dev server.

## Verification

Run `pnpm lint && pnpm typecheck && pnpm test`. Add `pnpm test:browser` for client-visible changes and `pnpm test:smoke` for Dockerfile or container changes.

Code comments are limited to tool directives, safety justifications and constraints. Pin a library or platform quirk with a test that fails without the handling. If no test can show it, put a one-line `// CONSTRAINT:` above the code it explains. Explain suppressions. For type assertions other than `as const` in `src/`, give the invariant in a preceding `// SAFETY:` line. Use names, types or tests for other explanations.

For GitHub issues use [the tracker conventions](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md).
