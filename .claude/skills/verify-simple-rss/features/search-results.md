# Search results

A search quotes the query and counts what matched. Matching Feeds lead as Feed rows. Matching Feed Items follow grouped by Feed, with the matched words on the deeper tone, and each group offers Search only here.

## Sub-features

- `search-feeds` shows matching Subscriptions as Feed rows: up to five for Everywhere, all of them in a search of Feeds.
- `search-groups` groups Feed Items under their Feed, in the order of each group's first result: its best under Best match, its newest under Newest. Each label counts its Feed Items.
- `search-marks` marks the words the index matched in the title and up to two lines of snippet. A match in the title alone shows no snippet.
- `search-only-here` narrows a search of everything to one Feed from its group's label.
- `search-scope` offers Search in, the scope or Everywhere, when there is a scope to leave or one to step back to; after stepping out of a Feed the choice reads This Feed. It offers Order, Best match or Newest, except for a search of Feeds.
- `search-nothing` says plainly when nothing matches, and a Feed gone from the Subscriptions offers Search everywhere. A failed search offers Retry.
- `search-return` opens a result, comes back to the search, saves from a result, and Back leaves for the screen the search was asked from.

## How to get to it (user POV)

- Type in the search line on any screen and press Enter.
- Press `/` outside a field, then type.
- On a Feed, the search line searches that Feed. On Feeds it searches your Feeds, and in the Library your saves.

## Driving it with verify and spec

Preconditions:

- The baseline holds.

- **Journey.** Run `verify journey --feature search-results`. It passes: it finds two Feed Items, saves one from its result, reloads, and narrows to one Feed and back. Look at its captures.
- **Render.** Run `verify sweep --tag search --screens search,search-feed,feeds`. No findings at any target. Sweep `feeds` too, because the Feed row is shared and the top bar check needs more than one screen.
- **Feeds first.** Run `unit tests/client/search.test.tsx -t "offers a Subscription whose name matches"`. It opens the Feed.
- **Marks.** Run `spec tests/browser/search.spec.ts -g "marks the words the index matched"`. It passes.
- **Groups and nothing.** Run `unit tests/client/search.test.tsx -t "grouped under their Feed|nothing matched"`. Both pass.
- **Narrow and scope.** Run `unit tests/client/search.test.tsx tests/client/navigation.test.tsx -t "narrows a search of everything|the scope a search takes"`. All pass.
- **Long names and old dates.** Run `spec tests/browser/design-invariants.spec.ts -g "a search inside a Feed"`. All widths pass.
- **Order.** Run `unit tests/client/search.test.tsx -t "ranks by newest|offers no ranking"`. Both pass.
- **Return.** Run `unit tests/client/navigation.test.tsx -t "opens its Feed from a search result"`. It passes.
- **Proof.** Look at `search/d1180/search.png` and `search/p320/search.png`, and keep the spec log.

## Gotchas

- The dev mock returns the same results for every query. Only the marks follow the query, so only a spec or the journey proves a real match.
- `search` searches Everywhere, so only `search-feed` shows Search in, in its action cell. The sweep shows no search of the Library or of Feeds.
- No client test covers the Feed-gone branch. The mock ignores Order. The five-Feed cap is the server’s, pinned in `tests/server/search/search.test.ts`.
- Wait for a result, not a fixed sleep: a real search answers when it answers, and the mock's Slow setting delays it.
- The Feed row is the same component as on Feeds, so sweep both after changing it.
