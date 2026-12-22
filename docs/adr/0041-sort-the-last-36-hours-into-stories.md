# Sort the last 36 hours into Stories with one full, server-checked answer, asked for when enough has arrived

Stories shows the entries of the last 36 hours, grouped by a model into Topics and Stories, with a Gist under each title. It is an overview for choosing what to read. The window is measured from each request, so it has no days, no calendar and no pages.

## Nothing is ranked or hidden

Every entry in the window is on the page exactly once, and every order follows a fixed rule. Entries not yet sorted come first, newest first. Topics keep the order they were created in, Stories are newest first by their newest entry, and the entries of a Story are oldest first. A Story that several publishers cover gets one sentence saying how its Feed Items relate, and is not moved up for it. Ranking by importance or by number of publishers was rejected: a score the User cannot check would decide what they see.

## An open page holds still

A page of Stories shows one answer until the User leaves for good. A sort that lands meanwhile does not move it, and coming back from an article or a Feed finds the same arrangement in the same place (ADR 0028). Swapping in the new arrangement on return was rejected, because the User would lose the row they had just left. What this accepts: a page left open for hours is hours old, and its legend, or its note on a phone, says when it was sorted.

## Every sort is a full one

A sort sends every entry in the window, with the Topic each one is in now, and the answer replaces the whole arrangement (`stories/sorting.ts` `Sorting`). The alternative was to return only what changes. It cost about a fifth less, $0.041 against $0.050 for 133 entries, and was as steady, but it was steady because it never moved anything: given four planted mistakes and told to correct them, it fixed none. A full sort that is shown the current Topics fixed all four in the one run that tested it, and in another none of 78 old entries changed Topic when 55 more arrived.

The model is shown the current Topics but not the current Stories. Without the Topics, about 24 of 133 entries changed Topic between two sorts. Two sorts that never saw the current Stories still formed the same five that hold several entries.

## The server checks the answer

Completeness is the server's rule and not the model's. `stories/arrangement.ts` `arrangementOf` takes any readable answer and places each entry at most once: an ID that was not sent is ignored, a repeated one keeps its first place, and whatever is left over stays in Not yet sorted. A Topic returned with its current ID keeps its stored name, and two Topics of one name become one. In 14 trial sorts the model placed every entry exactly once, so these checks have not yet been needed, but a page that silently loses a Feed Item could not be trusted.

The new arrangement replaces the old one in one transaction. An answer that is cut off, cannot be read, or places nothing leaves the old one as it was.

## A count and a wait decide when

A sort runs when 15 entries have arrived since the last one, or when one has waited 6 hours, and never within an hour of the last attempt. The first sort runs at once. Replayed over two weeks of real publication times with one, three or six visits a day, this left 6 to 7 entries unsorted when the page was opened, for about $10 a month. A timer every 4 hours cost the same and left 5 to 19. Sorting on opening as well as every 4 hours cost $10 to $13 and left 9 to 18, because the page is read before the answer arrives. So opening the page never starts a sort.

An entry the model left out waits 6 hours from that sort and does not count toward the 15. Otherwise a model that keeps leaving entries out would be paid for every hour. An answer that arrived and could not be used was also paid for, so the next attempt waits 6 hours and not one. An attempt is recorded before it is sent, so a crash or a restart cannot repeat it within the hour. Saving a key or a model forgets a failed attempt, because the User has changed what failed.

When Stories has not been opened for 7 days, neither Gists nor sorting run.

Sorting runs at OpenRouter's standard tier. The flex tier costs half as much, but it left 41% of 1,141 Gist requests unanswered in five trial passes, nearly all refused for lack of capacity, and a failed sort costs an hour. A Gist asks flex first and the standard tier at once when flex does not answer. Waiting an hour to try flex again was rejected, because the sort in between would run without that Gist. Flex is given 30 seconds. Left to the 120 seconds a model request may take, 15 of the 1,141 hung to the end, and one hanging last holds up the sort. Of 303 flex answers that were timed, 4 took longer than 30 seconds.

## OpenRouter, at a fixed address

Models are reached through OpenRouter only. A configurable address, for a local model or another service, was rejected: the key would go wherever the setting pointed, the installation would need an exception to its rule against private destinations (ADR 0005), and structured answers, reasoning efforts and error codes would differ at each address. The User still chooses the model.

## Gists only from material

A Gist is written only when there is more than the title to write it from. A model given a title alone restates or guesses. An entry without a Gist is a title alone, which is true.

## What this accepts

- A Story can lose or regain a Feed Item from one sort to the next. In the trial, one of eight Feed Items about one event dropped out of its Story and stayed in its Topic.
- One answer holds about 500 entries. A larger window would be cut off, which shows as an unusable answer, and the old arrangement stays.
- Grouping was proven on one large event. `stories:try` is how a prompt or a model is judged on real Feeds without changing the database.
- A hostile Feed Item can mislead the model about itself. In the trial, one that told the model to rename Topics and drop entries changed nothing. What a model writes is shown as plain text (ADR 0024).
