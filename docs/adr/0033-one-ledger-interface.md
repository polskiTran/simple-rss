# The client is one ledger interface

The client has one interface, and one way to build a screen. `app.tsx` `App` renders `screens/shell.tsx` `Shell` while the access gate is checked and once it opens, and `screens/gate-screens.tsx` `GateScreen` only when it stays closed. A screen composes only what `src/client/ui/index.ts` exports and takes every value from the token sheets. `tests/client/design-foundation.test.ts` refuses anything else in a screen, and its test names are the system's rules. A screen that needs something the primitives cannot draw gets a new primitive in `src/client/ui/` first.

The rejected alternative was the interface before this one, where each screen styled its own controls. Every new control invented another way to look pressable, and the design held only as long as review caught it.

The system is greyscale, with colour only in data. There are two exceptions. The action cell is the one coloured, rounded surface (ADR 0037). Links inside an article are blue (`--x-link`), because in long text an ink underline alone was too easy to miss. Pink was rejected for links because it already means Saved.
