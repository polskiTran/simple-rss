# Reader View

A Feed Item opened to read. The wall label on the left groups the way back, the Feed with the day, time and reading time, and the Reading Source shown when it is not the one chosen. Save, the Discussion, the Original webpage, Copy link, Copy for agent, Reading Source and Text size live in its action cell, whose star leaves a phone while you read down ([Action cell](./action-cell.md)). The title, the summary as a grey excerpt (never drawn when ingestion judged that it only repeats the opening of the Feed Content) and the body sit in the main columns, at most 66ch. Next follows the article, at the bottom of the window when the article is shorter than it.

## Sub-features

- `reader-label` groups the wall label a unit apart. At 760px and narrower the way back is hidden and the label sits above the title as two held lines: the Feed, cut to fit, beside the day, then the status line. The status reads `N min read`, or `Feed content for now, N min read` when Feed Content stands in for the chosen source, with `, shortened` when it was cut.
- `reader-title` sizes the title from the Text size, larger than the body and over the same width, so both end at one right edge. Above 760px its first line is level with the way back.
- `reader-open` shows the title and summary from the row at once when opened from a list. Opened by address, it holds every block with a placeholder until the Feed Item arrives, and a failed load offers Retry.
- `reader-body` keeps the summary while the body loads, fades the body in, and keeps the reading time's line so nothing moves. Past the server's deadline it says Waiting on the publisher, then Still reading the Original webpage.
- `reader-source` switches between Feed Content and the Original webpage, and falls back to Feed Content when the Original fails, and names the failure with Retry: in the wall label under the status line, or at 760px and narrower under the summary, where the body's placeholder was, so the title never moves. A source the Feed Item lacks is disabled.
- `reader-cell` holds Save, the Discussion, the Original webpage, Copy link (Copied for two seconds), Copy for agent (the article as Markdown under its title and address, offered once the article is shown), Reading Source and Text size, which is kept per device.
- `reader-next` follows the Digest with Next and `j`, steps back with `k`, and returns on Escape. Next shows its title whole, over as many lines as it needs, and cuts only the Feed name.
- `reader-outline` lists the `h2` and `h3` headings under Contents when there are three or more, marks the one being read, and is hidden at 760px and narrower.

## How to get to it (user POV)

- Choose a title in the Digest, a Feed, the Library or Search results.
- On a phone, tap anywhere on a row.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Source and deadline paths boot their own service with fixture upstreams.

- **Journey.** Run `verify journey --feature reader`. It passes: it reads the Original webpage, turns to Feed content, keeps the Text size across a reload, and returns on Escape. Look at its captures.
- **Render.** Run `verify sweep --tag reader --screens reader`. No findings at any target. The sweep opens the Digest's first Feed Item and waits for its body.
- **Read and return.** Run `spec tests/browser/reader.spec.ts -g "opens from the Digest"`, then `unit tests/client/navigation.test.tsx -t "the way back out of an opened screen"`. All pass.
- **Fallback.** Run `unit tests/client/reader.test.tsx -t "falls back to|rate-limited"`, then `spec tests/browser/reader.spec.ts -g "fallback"`. All pass.
- **Deadline.** Run `unit tests/client/reader.test.tsx -t "through a deadline|drops a deadline stage"`. Both pass: the summary stays through the deadline.
- **Copy for agent.** Run `unit tests/client/reader.test.tsx -t "agent"`. All pass.
- **Code.** Run `spec tests/browser/design-invariants.spec.ts -g "a code block in"`. Both schemes pass: every token is at least 4.5:1.
- **Renderer.** Run `spec tests/browser/reader.spec.ts -g "renderer"`. Both pass: it loads with the first article, before the response settles.
- **Cell.** Run `verify sweep --tag reader-cell --screens reader --targets d1180,p320 --cell open`, then `spec tests/browser/action-cell.spec.ts -g "opens the Reader View"`. No findings, and it passes.
- **Title.** Run `spec tests/browser/reader.spec.ts -g "sets a larger title"`. All three Text sizes pass.
- **Next.** Run `unit tests/client/reader.test.tsx -t "walks on via Next"`, then `spec tests/browser/reader.spec.ts -g "sets Next after|the end of the Reader View"`. All pass.
- **Phone.** Run `spec tests/browser/reader.spec.ts -g "Reader View at phone width"`. All pass.
- **Still while loading.** Run `spec tests/browser/reader.spec.ts -g "holds the article still|lands the article"`. All pass: the title holds while the Reading Source changes, and lands where its placeholder held it.
- **Keys.** Run `unit tests/client/stories.test.tsx -t "the Reader opened from Stories"`. All pass, for `j` and `k` in Stories only. For the Digest, on the sweep instance, open the Digest's first Feed Item, press `j` for the next, `k` to come back and Escape for the Digest.
- **Proof.** Look at `reader/d1180/reader.png` for Contents beside the body, and `reader/p320/reader.png` for the two-line label with no way back and no Contents. Keep the spec log.

## Gotchas

- The mock always answers with Feed Content, so the sweep never shows the Original webpage, a waiting note or a failure.
- Two state combinations once moved the title on phones, and neither shows in a settled screenshot: opening a Feed Item by address with a Feed name near the wrap point, and an Original webpage that fails so Feed Content stands in. The specs pin both; check a short name by hand whenever the wall label changes.
- `k` steps back only once the Digest around the Feed Item has loaded. A Reader View opened by address has no way back by `k`.
- The Markdown renderer loads on first open. On a cold Vite cache the first open can take seconds, and the sweep's wait covers it.
- The renderer shifts headings down a level, so `##` in a body is an `h3`.
