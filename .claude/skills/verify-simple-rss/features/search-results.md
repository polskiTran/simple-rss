# Search results

- Type in the search line on any screen and press Enter.
- Press `/` outside a field, then type.
- On a Feed, the search line searches that Feed. On Feeds it searches your Feeds, and in the Library your saves.

## Checks

- **Journey** `verify journey --feature search-results`
- **Render** `verify sweep --tag search --screens search,search-feed,feeds`
- **Feeds first** `unit tests/client/search.test.tsx -t "offers a Subscription whose name matches"`
- **Marks** `spec tests/browser/search.spec.ts -g "marks the words the index matched"`
- **Groups and nothing** `unit tests/client/search.test.tsx -t "grouped under their Feed|nothing matched"`
- **Narrow and scope** `unit tests/client/search.test.tsx tests/client/navigation.test.tsx -t "narrows a search of everything|the scope a search takes"`
- **Long names and old dates** `spec tests/browser/design-invariants.spec.ts -g "a search inside a Feed"`
- **Order** `unit tests/client/search.test.tsx -t "ranks by newest|offers no ranking"`
- **Return** `unit tests/client/navigation.test.tsx -t "opens its Feed from a search result"`

## Watch for

The mock changes marks but reuses results. Check real matches and ordering with the journey. Sweep Feeds alongside Search because they share a row. Also try a search scoped to the Library.
