# simple-rss UI verification map

This directory is the maintained source for verifying what a reader sees. Read the index, then use the matching file as the recipe.

## Baseline preconditions

- `verify.mjs up` has printed `ready`, and `verify.mjs doctor` exits 0.
- Screens come from the dev mock's `worst` dataset unless the recipe says otherwise.
- Specs boot their own service. They never need `up`, and they run against `dist/client`.
- Never drive an instance this run did not start. 5173, 5174 and 8080 are the developer's.

## Driving conventions

- `verify` below means `node .claude/skills/verify-simple-rss/scripts/verify.mjs`.
- `spec` below means `pnpm exec playwright test --workers=1`, after `pnpm build:client`.
- Prefer ARIA roles and accessible names. Classes appear here only for measured layout.
- Treat every command as literal.
- Use the words in `CONTEXT.md`: Feed, Feed Item, Digest, Library, Subscription, Rhythm, Cadence, Reader View, Reading Source, Search Scope.
- `unit` below means `pnpm exec vitest run --project client`. It needs no build. It proves behaviour in jsdom against stubbed answers, so it proves nothing about layout or a real server.
- `spec -g` and `unit -t` take a regular expression, so `a|b` runs both. When one side matches no test, the command still passes on the other. `verify recipes` finds those.

## Proof and skip reporting

- Sweep proof is the tag's `metrics.json` plus screenshots you have looked at.
- Path proof is the spec's pass line in its log.
- Report an unreachable path with the command tried and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Known findings

The app has these on `3e497c0`, so a sweep of them exits 1 before you change anything. `compare` leaves them out. Delete each line with its fix.

- `lane` at `t820`: the time of each row prints over the Lane.
- `search-feed` at `t820`: a result from another year runs its date past the edge, and the page scrolls sideways.
- `search-feed` at `p390`, `p320` and `z200`: a long Feed name runs past the edge in Search in.
- `feeds` with `--reads failed`: it goes on loading, with no message and no Retry.
- `reader` at every target: the punctuation in a code block is under 4.5:1.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behaviour. It then uses exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify and spec`, `Gotchas`.

## Features

- [Top bar](./top-bar.md) covers the places, the search line and the bar holding still across screens.
- [Digest](./digest.md) covers the days, Index rows, the Firehose fold and Lane, cards and phone rows.
- [Stories](./stories.md) covers the Layout that groups the last 36 hours: its contents, Topics, Stories, Gists and states.
- [Saving](./saving.md) covers Save beside the time, the pink wash, the Library and saving on a phone.
- [Reader View](./reader.md) covers the wall label, the body, the Reading Source and Next.
- [Search results](./search-results.md) covers Feed rows, groups, marks and scope.
- [Feeds list](./feeds-list.md) covers Rhythm groups, Add a Feed, Import and availability.
- [Feed](./feed.md) covers one opened Feed: its identity, Cadence, Feed Items, editing and its action cell.
- [Action cell](./action-cell.md) covers the star on every screen: opening, focus, closing and fit.
- [Signing in](./signing-in.md) covers Setup, Sign in and an installation that doesn’t answer.
- [Settings](./settings.md) covers its four pages: Reading, Stories, Export and Account.
