# Feed

- Choose a Feed's name on Feeds.
- Choose a Feed's name in a row of the Digest, the Library or Search results, or in the Reader View's wall label.

## Checks

- **Journey** `verify journey --feature feed`
- **Render** `verify sweep --tag feed --screens feed`
- **Cell** `verify sweep --tag feed-cell --screens feed --targets d1180,p320 --cell open`
- **Open** `unit tests/client/feed.test.tsx -t "opening one Feed"`
- **Reading Source** `spec tests/browser/subscriptions.spec.ts -g "changes the Reading Source by keyboard"`
- **Manage** `unit tests/client/feed.test.tsx -t "managing one Feed"`
- **Edit** `spec tests/browser/subscriptions.spec.ts tests/browser/screens.spec.ts -g "sets a custom name and description|renames and unsubscribes|with Save changes after the Description"`
- **Phone** `spec tests/browser/subscriptions.spec.ts -g "keeps the whole Cadence selectable|leaves the way back from a Feed|fits its options, its actions and its Cadence"`
- **Loading** `spec tests/browser/loading.spec.ts -g "lands each screen"`

## Watch for

Release the Feed and its Feed Items in both orders. Also try a Feed without a description.
