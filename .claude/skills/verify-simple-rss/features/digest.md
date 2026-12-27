# Digest

The Digest is its days; Layout, Firehose and the Day live in its action cell. In Index each day is a sticky label beside flat rows of title, Feed and time. Under Fold, a Firehose Feed with two or more Feed Items that day folds into one row. Under Lane, every Firehose Feed Item moves to the Lane, a single one included. Columns sets the same Feed Items as cards. Stories, the third Layout, has [its own file](./stories.md).

## Sub-features

- `digest-rows` gives each Feed Item a row: title, Feed in its Rhythm colour and cut with an ellipsis, time.
- `digest-day` labels each day Today, Yesterday or `Thursday 22 October`, with the year when it is not this year, sticky while its rows scroll. The action cell's Time arm holds a 5-week calendar: days without Feed Items are disabled and today is marked. Picking another day closes the cell; picking the day shown leaves it open.
- `digest-fold` folds a Firehose Feed into `N Feed Items`, the latest title in grey, the Feed and the span of times. Unfolded, the head says Fold and keeps its line and place; only the rows below move.
- `digest-lane` moves the day's Firehose Feed Items into the last three columns under Firehose: Lane.
- `digest-cards` sets Columns as cards, a fold as a card that scrolls inside itself.
- `digest-older` pages whole days with Show older days, up to fifty Feed Items a page, with Retry older days when a page fails.
- `digest-empty` says No Feeds yet with Add a Feed, Nothing yet before the first Feed Item lands, or Nothing on or before this day; a failed load offers Retry.
- `digest-legend` labels the Index columns at the foot of the screen: Day, Title, Feed and Time, plus Firehose when the Lane shows.
- `digest-phone` drops the legend, and Save and the time on unsaved rows, at 760px and narrower. The whole row opens its Feed Item, a fold head unfolds, and the Feed's name stays its own link. The Lane drops below the rows.

## How to get to it (user POV)

- Open the app, or choose Digest in the top bar.
- Choose a day in the action cell's calendar, or open `/digest` with a start day in the address.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Fold paths boot their own service and make one Feed a Firehose with forty Feed Items.

- **Journey.** Run `verify journey --feature digest`. It passes: it shows older days, goes to a day by the calendar, and keeps Columns across a reload. Look at its captures.
- **Render.** Run `verify sweep --tag digest --screens digest,columns,lane`. No findings at any target.
- **Cell.** Run `verify sweep --tag digest-cell --screens digest --targets d1180,p320 --cell open`. No findings; the calendar, Layout and Firehose arms fit.
- **Fold in place.** Run `spec tests/browser/digest.spec.ts -g "a Firehose Feed’s day"`. All pass, including the Columns card frame by frame.
- **Day and calendar.** Run `unit tests/client/digest.test.tsx -t "heads each day by its name|the Digest from a day"`. All pass.
- **Older days.** Run `unit tests/client/digest.test.tsx -t "shows older days from the day"`. It passes.
- **Coming back.** Run `spec tests/browser/digest.spec.ts -g "comes back"`. All pass, including a Feed Item that Show older days brought.
- **Phone.** Run `spec tests/browser/digest.spec.ts -g "the Digest on a phone|an unbroken title"`. All pass.
- **First frame.** Run `spec tests/browser/digest.spec.ts -g "at the top from its first frame"`. It passes.
- **Lane.** Run `spec tests/browser/design-invariants.spec.ts -g "the Lane at"`. All widths pass: the Lane starts clear of the times.
- **Legend.** Run `spec tests/browser/digest.spec.ts -g "never lets Tab hide"`. It passes.
- **Empty and failed.** Run `unit tests/client/digest.test.tsx -t "leads to Add a Feed|on their way|names a server failure plainly|ran out of time"`. All pass.
- **Proof.** Look at `digest/d1180/digest.png`, `digest/d1180/columns.full.png`, `digest/d1180/lane.png` and `digest/p320/digest.png`, and keep the spec log.

## Gotchas

- Layout and Firehose are kept per device in `localStorage`, and the sweep sets them itself. It shows no fold open, and no Columns with the Lane.
- In `lane`, `--data one` has no Firehose Feed, so it draws no Lane.
- A resting screenshot cannot show a fold moving. Only the frame-by-frame spec proves the head stays put.
- No spec pins the whole phone row opening its Feed Item. Tap one by hand if you change that.
- The `worst` dataset includes a very long URL title. A break inside an address is expected, and the sweep skips it.
