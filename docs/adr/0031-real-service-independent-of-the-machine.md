# Test the real service rather than a model of it

Tests of what the service does start all of it through the [harness](../../tests/support/service-harness.ts), on a real SQLite file. The cost is that each of them pays for that startup. Parsers, policies and other functions with plain inputs are tested directly.

## Rejected

- **An in-memory database.** It hides the filesystem, WAL and restart behaviour the container depends on.
- **Mocks of internal modules.** They tie tests to how the service is built rather than what it answers. Build part of the service by hand only for a state no request can arrange, such as holding password verification open during a reset.
- **Raising the time limit as the first answer to a slow test.** Try to remove the slow work. A raised limit can outlive its cause: in December 2026 one test still had 20 seconds but took 0.7 on an idle development machine and at most 2 on a busy one.

## Accepted

No assertion may depend on the machine's clock or timezone, and nothing enforces that. The suite also passed at UTC+14 on 30 December 2026.

## Revisit when

Startup becomes a large enough share of the suite's time that people stop running it.
