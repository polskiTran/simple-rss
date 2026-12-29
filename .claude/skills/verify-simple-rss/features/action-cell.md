# Action cell

The star at the bottom right of the Digest, Library, Feeds, a Feed, the Reader View and Search results. It opens that screen's options and actions as arms around it. Each arm's meaning belongs to its screen's file; this one covers the cell itself.

## Sub-features

- `cell-open` opens on a press of the star or `.`, except while a field has focus, and moves focus inside.
- `cell-focus` keeps Tab inside, and Escape closes it and returns focus to the star.
- `cell-outside` closes on a press outside, without acting on what is under the press.
- `cell-fits` keeps every arm on the screen, down to 320px.
- `cell-reading` takes the star away on a phone while an article is read down, in the Reader View only. Scrolling up, the top, the end, `.` and keyboard focus bring it back. An open cell stays.
- `cell-reduced` opens at once under reduced motion, and the star that leaves only fades.

## How to get to it (user POV)

- Press the star, or press `.` outside a field. Settings has no star.

## Driving it with verify and spec

Preconditions:

- The baseline holds.

- **Journey.** Run `verify journey --feature action-cell`. It passes: it opens and closes by key on all six screens, and keeps an Order across a reload. Look at its captures.
- **Fits.** Run `verify sweep --tag cell --cell open`. No findings at any target.
- **Keys and presses.** Run `spec tests/browser/action-cell.spec.ts`. All pass.
- **Reading on a phone.** Run `spec tests/browser/action-cell.spec.ts -g "while an article is read|on the other screens"`. All pass.
- **In a field.** Run `unit tests/client/digest.test.tsx -t "opens its options on ."`. It passes.
- **Reduced motion.** Run `spec tests/browser/design-invariants.spec.ts -g "opens the action cell instantaneously"`. It passes.
- **Proof.** Look at `cell/d1180/digest.png` and `cell/p320/reader.png`.

## Gotchas

- The sweep captures the cell 1.2 seconds after it opens. The way it opens and closes is motion, so judge that by hand.
- The sweep never scrolls the way a reader does, so it always shows the star. The specs pin when it leaves.
- At rest the star covers whatever is under it at the bottom right. That is the design, and the sweep doesn't report it.
