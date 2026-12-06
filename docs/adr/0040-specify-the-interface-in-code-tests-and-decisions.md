# Specify the interface in code, tests and decisions, never in a prose spec

The interface used to be specified twice: in code, and in two prose documents, one describing every screen in words and one listing the tokens and primitives. Both restated what the code ships, and both drifted. The primitive list claimed a test checked it after that check had been removed. ADRs cited sections of the screen document that no longer existed, and carried paragraphs of a retired interface above the one amendment that was still true. The verification recipe for the Digest described choice rows that had moved into the action cell. An agent that reads the docs before the code builds on decisions the code has already reversed, and the more carefully it reads, the worse it does.

So each fact about the interface has exactly one home, chosen by what checks it:

| Fact | Home | Checked by |
| --- | --- | --- |
| What a screen can be built from | `src/client/ui/index.ts` and each primitive's props | `pnpm typecheck`, `tests/client/ui-types.test.tsx` |
| Values: space, type, colour, motion | `src/client/ui/tokens.css`, `src/client/ui/cell.css` | `tests/client/design-foundation.test.ts` |
| Rules every screen keeps | Test names in `tests/client/design-foundation.test.ts` and `tests/browser/design-invariants.spec.ts`, and `biome.jsonc` | `pnpm test`, `pnpm test:browser`, `pnpm lint` |
| What a screen does | The screen in `src/client/screens/` and its tests in `tests/client/` and `tests/browser/` | `pnpm test`, `pnpm test:browser` |
| What a screen looks like | Rendered by the `verify-simple-rss` skill, never described | Looking at the screenshots |
| Why a rule or behaviour is the way it is | `docs/adr/` | `pnpm docs:check` |

An ADR states the decision as it stands. When a decision changes, its ADR is rewritten to say what is now true, and when it is reversed outright, the ADR is deleted. There are no amendment paragraphs and no superseded ADRs to read past; `git log` keeps the history for anyone who needs it. Prose may point at code, and `pnpm docs:check`, part of `pnpm lint`, refuses a pointer that leads nowhere: a backticked path that names no file, a backticked path followed by a backticked name the file does not contain, or a relative link to nothing.

A design question is answered with a throwaway prototype that is never committed. What it settles lands as primitives, tokens, tests and, when the reason is not obvious from them, an ADR.

What this accepts: there is no single document a person can read to see the whole interface. The sweep's screenshots across every width and theme are that view, and they cannot drift from what ships. A rule that no test can hold is not a rule of the system until one can.
