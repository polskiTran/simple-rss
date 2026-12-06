# Take the client's interactive behavior from Base UI

The client takes focus handling, keyboard behaviour and ARIA from Base UI (`Button`, `Toggle`, `Toggle Group`, `Dialog`) and draws every pixel itself, with `x-` classes keyed on the library's `data-*` attributes. Only `src/client/ui/` imports it. The rejected alternative is hand-written elements with hand-written ARIA, which costs nothing until a surface needs a focus trap, an Escape key and focus returned to its trigger, and is then wrong in ways only a screen reader finds.

Some controls stay native on purpose. The Timezone control is a `<select>` (`ui/field.tsx` `SelectField`), because a phone's own picker beats any listbox over four hundred zones. The OPML Import control is a native file input, and the Cadence squares are plain buttons, because wrapping 182 of them buys nothing.

There are no toasts or tooltips. A deferred answer, such as an OPML Import's outcome, goes in the screen's `aria-live` line. The action cell is the one overlay.

`Form` was considered and left out. The password forms apply one rule across two fields and answer with whole-form notes, and neither fits a per-field `validate` callback or an `errors` map keyed by field.
