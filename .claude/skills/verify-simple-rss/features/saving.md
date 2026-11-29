# Saving

A saved Feed Item sits on a pink wash and shows Saved beside its time, everywhere except the Library. Save appears beside the time on hover or keyboard focus. On a phone, rows never show Save: saving lives in the Reader View.

## Sub-features

- `save-reveal` shows Save on hover or keyboard focus only, and Saved always. A screen that cannot hover and is at least 760px wide shows Save always.
- `save-wash` sweeps the wash in from the left over 240ms, and back over 180ms, following the pressed state before the server answers. It fades instead under reduced motion.
- `save-name` names the toggle `Save <title>` or `Saved <title>`.
- `save-library` shows no wash in the Library. Unsaving there greys the row and leaves Save to undo it.
- `save-phone` saves only from the Reader View below 760px. A failed save puts Save back and shows a failure until dismissed.

## How to get to it (user POV)

- Hover a row in the Digest, a Feed or Search results, and choose Save.
- Tab to a row and on to its Save.
- Choose Library in the top bar.
- On a phone, open a Feed Item and choose Save in the Reader View.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Saving paths boot their own service, because a save is a real write.

- **Save and persist.** Run `spec tests/browser/library.spec.ts -g "saves from the Digest"`. It passes across a reload.
- **Reveal.** Run `spec tests/browser/library.spec.ts -g "shows Save on hover or keyboard focus only"`. It passes for pointer and keyboard.
- **Keyboard.** Run `spec tests/browser/library.spec.ts -g "save is keyboard-operable"`. It passes.
- **Library.** Run `spec tests/browser/library.spec.ts -g "unsaving in the Library keeps the row"`. It passes.
- **Phone.** Run `spec tests/browser/library.spec.ts -g "saves from the Reader View, never from the Digest"`, then `spec tests/browser/saving.spec.ts`. All pass.
- **Render.** Run `verify sweep --tag saving --screens digest,saved,feed,search --targets d1180,d1025,t820,p390`. No findings. The mock's saved Feed Items carry the wash outside `saved`, and `t820` shows Save without hover.
- **Proof.** Keep the spec log, and look at the wash in dark on `saving/d1025/digest.png`.

## Gotchas

- `verify` cannot prove a save. The mock's write is not stored, and it never fails, so only a spec counts.
- A mouse click also focuses the button, so `:focus-within` would keep Save visible. The rule uses `:focus-visible`.
- A search scoped to the Library still shows the wash. Only the Library screen drops it.
- The sweep screenshots a settled page. The wash's sweep is motion, so judge it in a spec or by hand.
- The `verify` screen key for the Library is still `saved`, after its route `/saved`.
