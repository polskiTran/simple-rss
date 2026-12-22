# The client is one ledger interface

The client has one interface, and one way to build a screen. `app.tsx` `App` renders `screens/shell.tsx` `Shell` while the access gate is checked and once it opens, and `screens/gate-screens.tsx` `GateScreen` only when it stays closed. A screen composes only what `src/client/ui/index.ts` exports and takes every value from the token sheets. `tests/client/design-foundation.test.ts` refuses anything else in a screen, and its test names are the system's rules. A screen that needs something the primitives cannot draw gets a new primitive in `src/client/ui/` first.

The rejected alternative was the interface before this one, where each screen styled its own controls. Every new control invented another way to look pressable, and the design held only as long as review caught it.

Settings is the exception to the ledger. It shows one page of labelled fields at a time (`ui/field.tsx` `Labelled`), because its forms used to open between the rows of one ledger and push the rest down the screen, and because an action there read as the value beside it. On a page of Settings the action that saves is filled, the others are underlined at rest, and no page rests with more than one filled. A dialog over the ledger was prototyped and rejected: it kept a button on every row, each of a different width.

The system is greyscale, with colour only in data. There are two exceptions. The action cell is the one coloured, rounded surface (ADR 0037). Links inside an article are blue (`--x-link`), because in long text an ink underline alone was too easy to miss. Pink was rejected for links because it already means Saved.

Italic outside an article means that a model wrote the words: a Gist, the sentence of a Story, or the name of a Topic. `ui/model-text.tsx` `ModelText` is the only primitive that sets it, and it takes plain text. Titles are the publisher's own and stay upright. A badge or a second colour beside each line was rejected, because a page of Stories holds a hundred of them. A Gist also has the word Gist before it for a screen reader, which does not announce italic.
