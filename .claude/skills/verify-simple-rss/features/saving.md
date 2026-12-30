# Saving

- Hover a row in the Digest, a Feed or Search results, and choose Save.
- Tab to a row and on to its Save.
- Choose Library in the top bar.
- On a phone, open a Feed Item and choose Save in the Reader View.

## Checks

- **Journey** `verify journey --feature saving`
- **Save and persist** `spec tests/browser/library.spec.ts -g "saves from the Digest"`
- **Reveal** `spec tests/browser/library.spec.ts -g "shows Save on hover or keyboard focus only"`
- **Library** `unit tests/client/saved.test.tsx`
- **Phone** `spec tests/browser/library.spec.ts -g "saves from the Reader View, never from the Digest"`
- **Failure** `spec tests/browser/saving.spec.ts`
- **Late failure** `unit tests/client/reader.test.tsx -t "after the Reader was left"`
- **Wash** `spec tests/browser/digest.spec.ts -g "sweeps the saved wash"`
- **Render** `verify sweep --tag saving --screens digest,saved,feed,search --targets d1180,d1025,t820,p390`

## Watch for

After a mouse click, move the pointer away. Click focus can keep Save visible. Check the wash in dark mode and search scoped to the Library. The sweep key for the Library is `saved`.
