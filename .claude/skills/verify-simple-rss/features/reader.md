# Reader View

A Feed Item opened to read. The wall label on the left groups the way back, the Feed with the day, time and reading time, and the Reading Source shown when it is not the one chosen. Save, the Discussion, the Original webpage, Copy link, Reading Source and Text size live in its action cell. The title, the summary as a grey excerpt and the body sit in the main columns, at most 66ch, with Next pinned to the bottom edge.

## Sub-features

- `reader-label` groups the wall label a unit apart. Below 760px it sits above the title as two held lines: the Feed, cut to fit, beside the day, then the status line, which names the Reading Source when it stands in for the chosen one.
- `reader-body` keeps the summary while the body loads, fades the body in, and keeps the reading time's line so nothing moves.
- `reader-source` switches between Feed Content and the Original webpage, and falls back to Feed Content when the Original fails.
- `reader-next` follows the Digest with Next and `j`, steps back with `k`, and returns on Escape.
- `reader-outline` follows the reading position with three or more headings, hidden below 760px.

## How to get to it (user POV)

- Choose a title in the Digest, a Feed, the Library or Search results.
- On a phone, tap anywhere on a row.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Source and deadline paths boot their own service with fixture upstreams.

- **Render.** Run `verify sweep --tag reader --screens reader`. No findings at any target. The sweep opens the Digest's first Feed Item and waits for its body.
- **Read and return.** Run `spec tests/browser/reader.spec.ts -g "opens from the Digest|walks Digest, Feed and Reader"`. Both pass.
- **Fallback.** Run `spec tests/browser/reader.spec.ts -g "falls back to structured Feed Content"`. It passes.
- **Next.** Run `spec tests/browser/reader.spec.ts -g "never dead-ends"`. It passes.
- **Phone.** Run `spec tests/browser/reader.spec.ts -g "Reader View at phone width"`. All three pass.
- **Proof.** Look at `reader/d1180/reader.png` and `reader/p320/reader.png`, and keep the spec log.

## Gotchas

- The mock always answers with Feed Content, so the sweep never shows the Original webpage, a waiting note or a failure.
- The Markdown renderer loads on first open. On a cold Vite cache the first open can take seconds, and the sweep's wait covers it.
- The renderer shifts headings down a level, so `##` in a body is an `h3`.
