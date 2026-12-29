# Keep each screen's options and actions in one action cell

Each screen used to open with rows of options and actions above its content, which pushed the content down on every visit for choices made rarely. Now every screen but Settings publishes them to one action cell (`ui/action-cell.tsx` `ActionCell`), which the shell draws once in the bottom-right corner (`ActionCellHost`) as a candy star that opens into arms. What a screen says stays in its ledger. What it offers goes in the cell. `tests/client/design-foundation.test.ts` refuses `Options` outside the cell and a screen without one.

A throwaway prototype compared four forms, and the User chose the candy star, a pink body that grows arms fused by metaball necks. It is the one rounded, coloured surface in the system, with its own palette in `ui/cell.css`.

The cell breaks three system rules on purpose.

- Its words hold 4.5:1 on its body and in its wells, not the ledger's 7:1 for ink. 7:1 is out of reach on a mid-pink body in dark.
- Opening with `.` and closing with Escape play the same motion as a press on the star, though keyboard shortcuts are never otherwise animated. The cell opens a few times a visit, not hundreds of times a day, and the motion shows where the arms come from.
- A pressed word sinks into a well as well as shrinking, because the cell's state shows through shadow and fill. A prototype compared that against carved type, raised keys and lit words. The well carries a transparent outline that forced colours draw.

The popup is a Base UI `Dialog` (ADR 0008) that stays mounted while closed, `inert` and `aria-hidden`, because the arms are measured before they open and fade out after.

What this accepts: options are one press further away, or a scroll up and a press on a phone in the Reader View, where the star leaves while an article is read down. A screen reader user meets them as a labelled dialog after the screen's content rather than as rows before it. A Feed's count, the Library's count and the list of Topics in Stories show only inside the cell. A list of Topics beside Stories was rejected: it took the column where every other screen says which group a row is in, so the Topic's name had to move in among the rows.
