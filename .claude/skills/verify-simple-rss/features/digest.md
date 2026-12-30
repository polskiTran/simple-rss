# Digest

- Open the app, or choose Digest in the top bar.
- Choose a day in the action cell's calendar, or open `/digest` with a start day in the address.

## Checks

- **Journey** `verify journey --feature digest`
- **Render** `verify sweep --tag digest --screens digest,columns,lane`
- **Cell** `verify sweep --tag digest-cell --screens digest --targets d1180,p320 --cell open`
- **Fold in place** `spec tests/browser/digest.spec.ts -g "a Firehose Feed’s day"`
- **Day and calendar** `unit tests/client/digest.test.tsx -t "heads each day by its name|the Digest from a day"`
- **Older days** `unit tests/client/digest.test.tsx -t "shows older days from the day"`
- **Coming back** `spec tests/browser/digest.spec.ts -g "comes back"`
- **Phone** `spec tests/browser/digest.spec.ts -g "the Digest on a phone|an unbroken title"`
- **First frame** `spec tests/browser/digest.spec.ts -g "at the top from its first frame"`
- **Lane** `spec tests/browser/design-invariants.spec.ts -g "the Lane at"`
- **Legend** `spec tests/browser/digest.spec.ts -g "never lets Tab hide"`
- **Empty and failed** `unit tests/client/digest.test.tsx -t "leads to Add a Feed|on their way|names a server failure plainly|ran out of time"`

## Watch for

The one-item dataset has no Firehose Feed. Check open folds, Columns with the Lane, and tapping a phone row separately.
