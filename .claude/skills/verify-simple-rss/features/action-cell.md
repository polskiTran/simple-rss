# Action cell

- Press the star, or press `.` outside a field. Settings has no star.

## Checks

- **Journey** `verify journey --feature action-cell`
- **Fits** `verify sweep --tag cell --cell open`
- **Keys and presses** `spec tests/browser/action-cell.spec.ts`
- **Reading on a phone** `spec tests/browser/action-cell.spec.ts -g "while an article is read|on the other screens"`
- **In a field** `unit tests/client/digest.test.tsx -t "opens its options on ."`
- **Reduced motion** `spec tests/browser/design-invariants.spec.ts -g "opens the action cell instantaneously"`

## Watch for

Check motion and the star while scrolling in Reader View. The sweep captures the settled cell at the top of the page.
