# Use Base UI for interaction and native controls where they fit

When screens styled their own controls, the same action looked different from screen to screen. The shared primitives in `src/client/ui/index.ts` give the ledger a consistent appearance. Base UI supplies keyboard and focus behaviour without imposing a style. A hand-built dialog would have to trap focus, handle Escape and return focus to the trigger.

Native controls give phones their own pickers for timezones and OPML files. A phone's picker handles over four hundred timezones better than a custom listbox. The Cadence squares are plain buttons because wrapping 182 of them adds nothing. Base UI's `Form` was considered and left out. It validates one field at a time, while checking a password confirmation involves two and some failures concern the whole form.

There are no toast or tooltip components. A late result, such as an OPML Import's outcome, goes in the screen's live line.
