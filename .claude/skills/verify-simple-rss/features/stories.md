# Stories

Stories is a Layout of the Digest. It shows the last 36 hours once, grouped into Topics and Stories by a model, under Not yet sorted for what the model has not placed. Each Topic's name is pinned in the label column while its rows pass, as a day's is in the Index. The list of Topics is in the action cell. Words a model wrote are in italic: a Topic's name, a Story's sentence and a Gist. Titles are upright.

## Sub-features

- `stories-legend` names the Topic and the title, names the model, and says when the Feed Items were sorted. At 760px and narrower a note at the top says it instead, with the count of Feed Items and Feeds. A screen reader gets the note at every width.
- `stories-topics` lists every Topic with its count in the Digest's action cell. It marks and focuses the one in view, goes to the one chosen and closes, and scrolls inside itself in a low window, fading at an edge with more past it.
- `stories-topic` heads each group with its name and `N Feed Items from M Feeds`. The heading is pinned while its Topic passes.
- `stories-row` sets the Feed and the time after the title, on its line, and they wrap with it. The Gist is on the line beneath, and Save is at the end of the row. A row ends where Search ends in a wide window, further along when that would be too narrow for a title, and at the window's edge when there is no room to spare. A long Feed name is never cut there, and a time never breaks. At 760px and narrower the Feed and time are under the Gist, with Saved at the end of their line.
- `stories-several-publishers` opens a Story with one sentence, then `3 publishers, 8 Feed Items` after it, then indented rows without Gists. At 760px and narrower the count is on its own line under the sentence. Without a sentence the count is the heading.
- `stories-one-publisher` shows the first row, then the rest indented, each with its own Gist.
- `stories-also-in` names the other Feeds that carry the same entry, between its Feed and the time, and wraps instead of being cut off.
- `stories-states` covers no key, no Feeds, an empty window, the first run, loading, a failed load, and five failures of the last sorting, each one line above the arrangement, which stays.
- `stories-held` keeps the page as it was after an article or a Feed opened from it, with any Save made there, and lets the Reader View step through the same order.

## How to get to it (user POV)

- Choose Stories under Layout in the Digest's action cell. The choice is kept on this device.
- Add an OpenRouter key and a model in Settings, or Stories says it needs them.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Specs sort with the fake OpenRouter in `tests/support/fake-openrouter.ts`, never the real one.

- **Journey.** Run `verify journey --feature stories`. It passes: it asks for a key, takes one, shows a sorting, and keeps a save made while reading. Look at its captures.
- **Worst case.** Run `verify sweep --tag stories --screens stories`. No findings at any target.
- **Ordinary day.** Run `verify sweep --tag stories-typical --screens stories --data typical`. No findings. Judge the look from these shots, not from the worst case.
- **States.** Run `verify sweep --tag stories-state --screens stories --data typical --targets d1440,p390 --param stories=no-key`. Repeat with `no-feeds`, `nothing`, `first-run`, `key-refused`, `out-of-credits`, `model-unavailable`, `no-answer`, `unusable-answer`, `unavailable`, `unreachable` and `loading`.
- **Holding still.** Run `spec tests/browser/stories.spec.ts -g "holds still"`. It passes, with a sorting in between.
- **Topics.** Run `spec tests/browser/stories.spec.ts -g "Topic|last name|pinned"`. All pass.
- **Rows.** Run `spec tests/browser/stories.spec.ts -g "steps through the Reader|nearer its own rows|after the title|after its sentence|right to left|wraps a long Feed name|keeps Save in one place|ends a row where Search ends|under the Gist|shows a save made in the Reader"`. All pass.
- **What it says.** Run `unit tests/client/stories.test.tsx -t "the arrangement|what Stories says of itself"`. All pass.
- **Topics in the cell.** Run `verify sweep --tag stories-cell --screens stories --cell open`. No findings at any target.
- **Loading.** Run `spec tests/browser/loading.spec.ts -g "lands Stories"`. Both widths pass.
- **Overflow.** Run `spec tests/browser/design-invariants.spec.ts -g "Stories"`. All four widths pass.
- **Proof.** Look at `stories-typical/d1440/stories.png` and `stories-typical/p390/stories.png`, and keep the spec logs.

## Gotchas

- The Story of several publishers in `typical` is below the fold, so judge it from `stories.full.png`.
- The held page lives in memory. A reload loads it anew, so a probe that uses `page.goto` between steps proves nothing about it.
- The list of Topics fades by a scroll-driven animation, which never finishes. A probe that waits for every animation hangs unless it skips those.
- WebKit measures a percentage in `max-width` against the whole grid instead of the row's columns, so a row limited that way ends too far right there. The specs run Chromium only. After changing how wide a row is, sweep with `--browser webkit` and look.
