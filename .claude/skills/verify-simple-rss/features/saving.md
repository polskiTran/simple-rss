# Saving

A saved Feed Item sits on a pink wash and shows Saved, everywhere except the Library. Save appears in the same place on hover or keyboard focus: beside the time, or at the end of the row in Stories. On a phone, rows never show Save: saving lives in the Reader View. Saved still shows on saved rows outside the Library.

## Sub-features

- `save-reveal` shows Save on hover or keyboard focus only, and Saved always outside the Library. A screen that cannot hover and is wider than 760px shows Save always. The rule follows width alone, so a desktop window 760px or narrower hides row Save too.
- `save-wash` sweeps the wash in from the left over 240ms, and back over 180ms, following the pressed state before the server answers. It fades instead under reduced motion.
- `save-name` names a row's toggle `Save <title>` or `Saved <title>`. The Reader View's action is plain Save or Saved.
- `save-library` shows no wash in the Library, and hides Saved until hover or focus. Unsaving there greys the row and leaves Save to undo it.
- `library-order` groups the Library by the month each Feed Item was saved, newest first. The Order in its action cell turns it to oldest first or groups it by Feed, and Show older saves pages on. A Feed no longer subscribed keeps its name there, in grey and without a link.
- `save-phone` saves only from the Reader View at 760px and narrower. A saved row there shows its time; an unsaved one hides it.
- `save-failure` puts the pressed state back when a save or an unsave fails, at any width, and shows a line that stays in view until Dismiss, even when the failure lands after leaving the Reader View.

## How to get to it (user POV)

- Hover a row in the Digest, a Feed or Search results, and choose Save.
- Tab to a row and on to its Save.
- Choose Library in the top bar.
- On a phone, open a Feed Item and choose Save in the Reader View.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Saving paths boot their own service, because a save is a real write.

- **Journey.** Run `verify journey --feature saving`. It passes: it saves a row, reloads, finds it in the Library, and unsaves it there. Look at its captures.
- **Save and persist.** Run `spec tests/browser/library.spec.ts -g "saves from the Digest"`. It passes across a reload.
- **Reveal.** Run `spec tests/browser/library.spec.ts -g "shows Save on hover or keyboard focus only"`. It passes for pointer and keyboard.
- **Library.** Run `unit tests/client/saved.test.tsx`. All pass: an unsaved row kept in place, months, Order, paging, and the empty and failed states.
- **Phone.** Run `spec tests/browser/library.spec.ts -g "saves from the Reader View, never from the Digest"`. It passes.
- **Failure.** Run `spec tests/browser/saving.spec.ts`. It passes: the line stays in view until Dismiss.
- **Late failure.** Run `unit tests/client/reader.test.tsx -t "after the Reader was left"`. It passes.
- **Wash.** Run `spec tests/browser/digest.spec.ts -g "sweeps the saved wash"`. It passes, on a fold row.
- **Render.** Run `verify sweep --tag saving --screens digest,saved,feed,search --targets d1180,d1025,t820,p390`. No findings. The mock's saved Feed Items carry the wash outside `saved`, and `t820` shows Save without hover.
- **Proof.** Keep the spec log, and look at the wash in dark on `saving/d1025/digest.png`.

## Gotchas

- A sweep cannot prove a save. The mock's write is not stored, and it never fails.
- A mouse click also focuses the button, so `:focus-within` would keep Save visible. The rule uses `:focus-visible`. No test clicks with a mouse and then moves the pointer away, so check that by hand.
- A search scoped to the Library still shows the wash. Only the Library screen drops it.
- The sweep screenshots a settled page. The wash's sweep is motion, so judge it in a spec or by hand.
- The `verify` screen key for the Library is still `saved`, after its route `/saved`.
