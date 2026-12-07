# Digest

The Digest is its days; Layout, Firehose and the Day live in its action cell. In Index each day is a sticky label beside flat rows of title, Feed and time. Under Fold, a Firehose Feed with two or more Feed Items that day folds into one row. Under Lane, every Firehose Feed Item moves to the Lane, a single one included. Columns and Wall set the same Feed Items as cards.

## Sub-features

- `digest-rows` gives each Feed Item a row: title, Feed in its Rhythm colour and cut with an ellipsis, time.
- `digest-day` labels each day Today, Yesterday or `Thursday 22 October`, with the year when it is not this year, sticky while its rows scroll. The action cell's Time arm holds a 5-week calendar: days without Feed Items are disabled and today is marked. Picking another day closes the cell; picking the day shown leaves it open.
- `digest-fold` folds a Firehose Feed into `N Feed Items`, the latest title in grey, the Feed and the span of times. Unfolded, the head says Fold and keeps its line and place; only the rows below move.
- `digest-lane` moves the day's Firehose Feed Items into the last three columns under Firehose: Lane.
- `digest-cards` sets Columns and Wall as cards, a fold as a card that scrolls inside itself.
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

- **Render.** Run `verify sweep --tag digest --screens digest`. No findings at any target.
- **Cell.** Run `verify sweep --tag digest-cell --screens digest --targets d1180,p320 --cell open`. No findings; the calendar, Layout and Firehose arms fit.
- **Fold in place.** Run `spec tests/browser/digest.spec.ts -g "a Firehose Feed’s day"`. All pass, including each card layout frame by frame.
- **Day and calendar.** Run `spec tests/browser/digest.spec.ts -g "heads today’s Feed Items|starts from a day in the address"`. Both pass.
- **Older days and coming back.** Run `spec tests/browser/digest.spec.ts -g "Show older days goes on|comes back"`. All pass.
- **Phone.** Run `spec tests/browser/digest.spec.ts -g "the Digest on a phone|an unbroken title"`. All pass.
- **Failure and legend.** Run `spec tests/browser/digest.spec.ts -g "names a network loss|never lets Tab hide"`. Both pass.
- **Wall.** Run `spec tests/browser/action-cell.spec.ts -g "lays the Digest out as the Wall"`. It passes.
- **Proof.** Look at `digest/d1180/digest.png` and `digest/p320/digest.png`, and keep the spec log.

## Gotchas

- The sweep shows only the default Index with Fold. Layout and Firehose are kept per device in `localStorage`, so another layout needs a spec or a click.
- The sweep never shows the Lane, and only `spec tests/browser/digest.spec.ts -g "beside the Lane"` covers it, at phone width. Choose Firehose: Lane in the cell by hand to check the aside in the last columns at d1180.
- A resting screenshot cannot show a fold moving. Only the frame-by-frame spec proves the head stays put.
- No spec pins the whole phone row opening its Feed Item. Tap one by hand if you change that.
- The `worst` dataset includes a very long URL title. A break inside an address is expected, and the sweep skips it.
