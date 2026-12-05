# The action cell presses state into wells

The action cell's candy has depth and one light, white from the top left, but its words sat flat on it as ledger type, the chosen one marked by a 7px ink square. A throwaway prototype put four answers behind a picker, each giving the words more of the material: Engraved (the type carved in, the mark an ink pit), Wells (only state carved in), Keys (every word a raised key that sinks when chosen) and Lit (the chosen word lit from inside the gel). The User chose Wells.

A chosen word, a word while it is pressed, an action that stays pressed (Saved) and the cell's field each sit in a well: a pill of `--x-cell-well` carved by `--x-cell-carve`, shaded under its top-left lip and lit along its bottom-right one, reaching `--x-three-quarters` past its text. The ink square is gone. The well fades in over `--duration-press`, and the word still shrinks by `--scale-press`. The field keeps the ledger's ink foot under focus. Every other word in the cell stays a ledger word. The primitives poured into an arm (`Options`, `Action`, `FileAction`, `DayCalendar`) keep their own forms and take only the cell's palette.

## Why the others lost

- **Engraved** changed nothing visible at 13px in dark.
- **Keys** made every control a second material competing with the gel, made the arms taller, added a key shape the system has nowhere else, and broke press-only-shrinks for every control.
- **Lit** added a second light to a material that already has one, and in light the glow had little room above a ground at L 0.875, so it read as a smudge or a hover.

## What this amends

- **`docs/DESIGN_SYSTEM.md` Motion.** "Every pressable shrinks by `--scale-press` and nothing else" holds everywhere but the cell, whose words also sink into their wells while held.
- **ADR 0037.** The cell's contrast promise covers the well: `tests/client/design-foundation.test.ts` holds ink and grey at 4.5:1 on `--x-cell-well` as on `--x-cell-ground`. In dark the well's floor sits a little lighter than the body, as `--x-cell-tone` does, because a darker floor left the field's grey placeholder at 4.3:1.

## What this accepts

Columns of choices stand two units apart instead of one and a quarter, so a well never crowds the next word, and the View arm is wider. Below 760px a row's words wrap whole instead of keeping the desktop columns. The state shows only through shadow and fill, so the well carries a transparent outline that forced colours draw.
