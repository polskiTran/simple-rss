# Stories

Stories is a Layout of the Digest. It shows the last 36 hours once, grouped into Topics and Stories by a model, under Not yet sorted for what the model has not placed. A list of contents stands beside the page, or above it at 760px and narrower. Words a model wrote are in italic: a Topic's name, a Story's sentence and a Gist. Titles are upright.

## Sub-features

- `stories-note` counts the Feed Items and Feeds, says when they were sorted, and names the model.
- `stories-contents` lists every Topic with its count, marks the one in view in ink, goes to the one chosen, and scrolls inside itself when it is taller than the window.
- `stories-topic` heads each group with its name and `N Feed Items from M Feeds`. At 760px and narrower the heading is pinned while its Topic passes.
- `stories-several-publishers` opens a Story with one sentence and `3 publishers, 8 Feed Items`, then indented rows without Gists. Without a sentence the count is the heading.
- `stories-one-publisher` shows the first row, then the rest indented, each with its own Gist.
- `stories-also-in` names the other Feeds that carry the same entry, after its Feed.
- `stories-states` covers no key, no Feeds, an empty window, the first run, loading, a failed load, and five failures of the last sorting, each one line above the arrangement, which stays.
- `stories-held` keeps the page as it was after an article or a Feed opened from it, with any Save made there, and lets the Reader View step through the same order.

## How to get to it (user POV)

- Choose Stories under Layout in the Digest's action cell. The choice is kept on this device.
- Add an OpenRouter key and a model in Settings, or Stories says it needs them.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Specs sort with the fake OpenRouter in `tests/support/fake-openrouter.ts`, never the real one.

- **Worst case.** Run `verify sweep --tag stories --screens stories`. No findings at any target.
- **Ordinary day.** Run `verify sweep --tag stories-typical --screens stories --data typical`. No findings. Judge the look from these shots, not from the worst case.
- **States.** Run `verify sweep --tag stories-state --screens stories --data typical --targets d1440,p390 --param stories=no-key`. Repeat with `no-feeds`, `nothing`, `first-run`, `key-refused`, `out-of-credits`, `model-unavailable`, `no-answer`, `unusable-answer`, `unavailable`, `unreachable` and `loading`.
- **Holding still.** Run `spec tests/browser/stories.spec.ts -g "holds still"`. It passes, with a sorting in between.
- **Contents.** Run `spec tests/browser/stories.spec.ts -g "Topic|contents|pinned"`. All pass.
- **Loading.** Run `spec tests/browser/loading.spec.ts -g "lands Stories"`. Both widths pass.
- **Overflow.** Run `spec tests/browser/design-invariants.spec.ts -g "Stories"`. All four widths pass.
- **Proof.** Look at `stories-typical/d1440/stories.png` and `stories-typical/p390/stories.png`, and keep the spec logs.

## Gotchas

- The sweep captures the top of the page. The Story of several publishers in `typical` is further down, so scroll to it in a probe to judge it.
- The broken-word check skips the contents list. A single word longer than the narrow column at `t820` has to break there.
- The held page lives in memory. A reload loads it anew, so a probe that uses `page.goto` between steps proves nothing about it.
- On a phone the placeholder draws the note and the contents only. The rows start below a list whose length it cannot know, so bars for them would jump when it lands.
