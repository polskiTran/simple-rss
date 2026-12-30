# Reader View

- Choose a title in the Digest, a Feed, the Library or Search results.
- On a phone, tap anywhere on a row.

## Checks

- **Journey** `verify journey --feature reader`
- **Render** `verify sweep --tag reader --screens reader`
- **Read and return** `spec tests/browser/reader.spec.ts -g "opens from the Digest"` then `unit tests/client/navigation.test.tsx -t "the way back out of an opened screen"`
- **Fallback** `unit tests/client/reader.test.tsx -t "falls back to|rate-limited"` then `spec tests/browser/reader.spec.ts -g "fallback"`
- **Deadline** `unit tests/client/reader.test.tsx -t "through a deadline|drops a deadline stage"`
- **Copy for agent** `unit tests/client/reader.test.tsx -t "agent"`
- **Code** `spec tests/browser/design-invariants.spec.ts -g "a code block in"`
- **Renderer** `spec tests/browser/reader.spec.ts -g "renderer"`
- **Cell** `verify sweep --tag reader-cell --screens reader --targets d1180,p320 --cell open` then `spec tests/browser/action-cell.spec.ts -g "opens the Reader View"`
- **Title** `spec tests/browser/reader.spec.ts -g "sets a larger title"`
- **Next** `unit tests/client/reader.test.tsx -t "walks on via Next"` then `spec tests/browser/reader.spec.ts -g "sets Next after|the end of the Reader View"`
- **Phone** `spec tests/browser/reader.spec.ts -g "Reader View at phone width"`
- **Still while loading** `spec tests/browser/reader.spec.ts -g "holds the article still|lands the article"`
- **Keys** `unit tests/client/stories.test.tsx -t "the Reader opened from Stories"`
- In the Digest, open a Feed Item, step forward with `j`, back with `k` and return with Escape.

## Watch for

The mock shows Feed Content. Use the real service for Original webpage extraction, delays and failures. Check the title on phones with a Feed name close to wrapping and after fallback. Open by address as well as from the Digest.
