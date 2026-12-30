---
name: delete-comment
description: Remove code comments in Simple RSS and preserve any non-obvious constraints.
---

Run `pnpm comments:list` with the requested paths. Leave tool directives, safety justifications and constraints intact.

- Delete stale explanations and restatements.
- For a quirk, remove the handling and run the tests. If one fails, the test is enough. If none does, check that the handling is still needed. Add a test if it is, or a `// CONSTRAINT:` if no test can show it.
- For a design trade-off, apply the [documentation rule](../../../AGENTS.md#documentation).
- If a comment excuses a workaround, report the underlying issue separately.

Run `pnpm comments:lock` if the baseline dropped, then `pnpm comments:check`. Never increase an allowance.
