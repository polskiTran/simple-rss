# Digest

The Digest is a ledger of three choice rows (Layout, Firehose, Day), then the days. In Index each day is a sticky label beside flat rows of title, Feed and time. A Firehose Feed with two or more Feed Items that day folds into one row, or moves to a Lane. Columns and Wall set the same Feed Items as cards.

## Sub-features

- `digest-rows` gives each Feed Item a row: title, Feed in its Rhythm colour and cut with an ellipsis, time.
- `digest-day` labels each day Today, Yesterday or `Thursday 22 October`, sticky while its rows scroll. The Day row opens a 5-week calendar.
- `digest-fold` folds a Firehose Feed into `N Feed Items`, the latest title in grey, the Feed and the span of times. Unfolded, the head says Fold and keeps its line and place; only the rows below move.
- `digest-lane` moves the day's Firehose Feed Items into the last three columns under Firehose: Lane.
- `digest-cards` sets Columns and Wall as cards, a fold as a card that scrolls inside itself.
- `digest-older` pages whole days with Show older days.
- `digest-phone` drops Save and times below 760px. The whole row opens its Feed Item, a fold head unfolds, and the Feed's name stays its own link.

## How to get to it (user POV)

- Open the app, or choose Digest in the top bar.
- Choose a day from the Day row, or open `/digest` with a start day in the address.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Fold paths boot their own service and make one Feed a Firehose with forty Feed Items.

- **Render.** Run `verify sweep --tag digest --screens digest`. No findings at any target.
- **Fold in place.** Run `spec tests/browser/digest.spec.ts -g "a Firehose Feed’s day"`. All pass, including each card layout frame by frame.
- **Day and calendar.** Run `spec tests/browser/digest.spec.ts -g "heads today’s Feed Items|starts from a day in the address"`. Both pass.
- **Older days and coming back.** Run `spec tests/browser/digest.spec.ts -g "Show older days goes on|comes back"`. All pass.
- **Phone.** Run `spec tests/browser/digest.spec.ts -g "the Digest on a phone|an unbroken title"`. All pass.
- **Proof.** Look at `digest/d1180/digest.png` and `digest/p320/digest.png`, and keep the spec log.

## Gotchas

- The sweep shows only the default Index with Fold. Layout and Firehose are kept per device, so another layout needs a spec or a click.
- A resting screenshot cannot show a fold moving. Only the frame-by-frame spec proves the head stays put.
- No spec pins the whole phone row opening its Feed Item. Tap one by hand if you change that.
- The `worst` dataset includes a very long URL title. A break inside an address is expected, and the sweep skips it.
- The end of a Quiet Spell is not shown, on purpose (`docs/DESIGN.md`).
