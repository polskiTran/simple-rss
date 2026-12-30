# Simple RSS

Use pnpm with Node 22+. Start API changes in `src/shared/api.ts`. Use [the glossary](CONTEXT.md) for domain names. The [architecture overview](docs/ARCHITECTURE.md) links to service boundaries and data flows.

Read the [decisions](docs/adr/) your change touches. Flag a conflict before changing a decision. Keep its rationale current or remove it when reversed. Add an ADR only for a surprising choice that is hard to reverse and has a real alternative. Update affected user guidance with the change. For an unexplained constraint, check the history with `git log -S`.

Document what the code and tests cannot show and a future decision could depend on: rejected alternatives, measurements with their date and conditions, outside constraints, intent and accepted costs. Length is not a concern. Link to code instead of describing it. When a change touches Markdown, have a fresh agent look for each changed claim in the code, and cut each one the code already shows. This file loads in every session, so it holds only what most tasks need.

## Server

Use `Retrieval` for all outbound HTTP (ADR 0005). Declare a shared interface where it is consumed, not where it is built. The [dependency check](tests/server/architecture.test.ts) counts type imports but cannot see cycles through top-level server files.

Exercise the service through `tests/support/service-harness.ts` with its clock, temporary SQLite and fixture upstreams. Mirror the server folder under `tests/server/`. Reserve the root for cross-folder tests.

## Client

[DESIGN.md](DESIGN.md) explains the design choices. Compose screens from `src/client/ui/index.ts`. Check the [design tests](tests/client/design-foundation.test.ts) and [browser invariants](tests/browser/design-invariants.spec.ts) when changing primitives. Keep throwaway prototypes outside the repo.

Use [verify-simple-rss](.claude/skills/verify-simple-rss/SKILL.md) for screenshots and interaction checks. Never drive ports 5173, 5174 or 8080. They can expose the developer's real Feeds and Session.

## Verification

Run `pnpm lint && pnpm typecheck && pnpm test`. Add `pnpm test:browser` for client-visible changes and `pnpm test:smoke` for Dockerfile or container changes.

Code comments are limited to tool directives, safety justifications and constraints. Pin a library or platform quirk with a test that fails without the handling. If no test can show it, put a one-line `// CONSTRAINT:` above the code it explains. Explain suppressions. For type assertions other than `as const` in `src/`, give the invariant in a preceding `// SAFETY:` line. Use names, types or tests for other explanations.

For GitHub issues use [the tracker conventions](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md).
