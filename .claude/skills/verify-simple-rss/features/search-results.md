# Search results

A search quotes the query and counts what matched. Matching Feeds lead as Feed rows. Matching Feed Items follow grouped by Feed, with the matched words on the deeper tone, and each group offers Search only here.

## Sub-features

- `search-feeds` shows matching Subscriptions as Feed rows: up to five for Everywhere, all of them in a search of Feeds.
- `search-groups` groups Feed Items under their Feed, in the order of each group's best result.
- `search-marks` marks the words the index matched in the title and up to two lines of snippet.
- `search-only-here` narrows a search of everything to one Feed from its group's label.
- `search-scope` offers In, the scope's name or Everywhere, when there is a scope to leave, and Order, Best match or Newest, except for a search of Feeds.
- `search-nothing` says plainly when nothing matches, and a Feed gone from the Subscriptions offers Search everywhere.

## How to get to it (user POV)

- Type in the search line on any screen and press Enter.
- Press `/` outside a field, then type.
- On a Feed, the search line searches that Feed.

## Driving it with verify and spec

Preconditions:

- The baseline holds.

- **Render.** Run `verify sweep --tag search --screens search`. No findings at any target.
- **Feeds first.** Run `spec tests/browser/search.spec.ts -g "offers a Subscription whose name matches"`. It opens the Feed.
- **Marks.** Run `spec tests/browser/search.spec.ts -g "marks the words the index matched"`. It passes.
- **Narrow and scope.** Run `spec tests/browser/search.spec.ts -g "narrows a search of everything|scopes itself to the opened Feed"`. Both pass.
- **Phone.** Run `spec tests/browser/search.spec.ts -g "answers inside the screen"`. It passes at 320px.
- **Proof.** Look at `search/d1180/search.png` and `search/p320/search.png`, and keep the spec log.

## Gotchas

- The dev mock returns the same results for every query. Only the marks follow the query, so only a spec proves a real match.
- The sweep searches Everywhere, so it shows no In row. A scoped search needs a spec.
- Results arrive after a pause. Wait for a result, not a fixed sleep.
- The Feed row is the same component as on Feeds, so sweep both after changing it.
