# Stories

Stories helps the User choose what to read. A model summarizes and groups the window; every entry stays reachable on the page even if the model leaves it out.

The trials below ran in December 2026.

## Gists

- A title alone is too little evidence. The model restates it or guesses. An entry without a Gist is still accurate.
- Each request holds one Feed Item, so one publisher's text cannot affect another's Gist. Several together would cost less.

## Sort the whole window every time

Asking only for changes cost $0.041 against $0.050 for 133 entries and kept Topics just as steady. It was steady because it never moved anything. Told to correct four planted mistakes, it fixed none. A full sort fixed all four in the one run that tested it.

The model sees the current Topics. Without them, about 24 of 133 entries changed Topic between sorts. With them, none of 78 old entries moved when 55 more arrived. It does not see the current Stories, because two sorts without them still formed the same five Stories with several entries.

A failed sort leaves the previous arrangement available.

## When to pay for a sort

Opening Stories is too late to sort for that visit. The reader starts before the answer arrives, and replacing the page would lose their place. Showing the new arrangement on return from an article was rejected for the same reason. We accept that an open page can grow stale.

We replayed two weeks of publication times with one, three or six visits a day.

| Sort | Unsorted at opening | Cost a month |
| --- | --- | --- |
| After 15 arrivals or a six-hour wait, at most hourly (chosen) | 6–7 | About $10 |
| Every four hours | 5–19 | About $10 |
| Every four hours and on opening | 9–18 | $10–13 |

[Scheduling](../../src/server/stories/sorting.ts) excludes entries omitted in the last answer from the arrival count to avoid paying repeatedly for the same omissions. An unusable answer was also paid for, so it earns the longer wait. [Recording the attempt before dispatch](../../src/server/stories/sorting-state.ts) keeps a restart from skipping the wait.

## How to handle failures

The flex tier costs half as much. In five trial passes it left 41% of 1,141 Gist requests unanswered, nearly all refused for lack of capacity. A failed sort delays the whole window, so it goes straight to the standard tier. A Gist tries flex first and then the standard tier at once. Waiting an hour to try flex again was rejected because the sort in between would run without that Gist.

Flex gets 30 seconds. Of 303 timed answers, 4 took longer. With the full 120-second deadline, 15 of the 1,141 requests hung to the end, and one that hangs last holds up the sort. [The retry tests](../../tests/server/stories/gists.test.ts) distinguish no answer from an unusable answer, an account failure and work withdrawn by the installation.

The User chooses the model. In a blind five-way trial on 202 real entries (30 December 2026), `deepseek/deepseek-v4.1-flash-1214` at `max` sorting effort tied `google/gemini-helium` at `high` (42/50) at roughly one-twentieth the cost per sort ($0.012 vs. $0.243), while `google/gemini-helium` hit its quality/cost knee at `low` (40/50, $0.064). [Effort selection](../../src/server/stories/openrouter.ts) uses that price boundary, and [sorting](../../src/server/stories/sorting.ts) keeps a 64,000-token ceiling because 16,000 truncated `deepseek/deepseek-v4.1-flash-1214` at `low` on 206 entries. A configurable endpoint could receive the key, require exceptions for [private destinations](retrieval.md#destinations) and change the meaning of structured answers and errors. See [what goes to OpenRouter](../ARCHITECTURE.md#what-is-sent-to-openrouter).

## Known limits

- A Story can lose a Feed Item between sorts. In the trial one of eight about the same event dropped out of its Story and stayed in its Topic.
- One answer holds about 500 entries. A larger window would be cut off, count as unusable and leave the old arrangement in place.
- Grouping was tested on one large event and a 202-entry multi-feed window. Use `stories:try` to judge a prompt or model on real Feeds.
- A hostile Feed Item can mislead the model about itself. In the trial, one that told the model to rename Topics and drop entries changed nothing. Briefing citations ask the model for IDs only because `[[id|Feed]]` broke on Feed titles containing `|` and allowed misattributed feeds. Show all model text as plain text, never as Markdown, so it cannot add arbitrary links.
