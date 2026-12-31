# Stories

- Choose Stories under Layout in the Digest's action cell. The choice is kept on this device.
- Add an OpenRouter key and a model in Settings, or Stories says it needs them.

## Checks

- **Journey** `verify journey --feature stories`
- **Worst case** `verify sweep --tag stories --screens stories`
- **Ordinary day** `verify sweep --tag stories-typical --screens stories --data typical`
- **States** `verify sweep --tag stories-state --screens stories --data typical --targets d1440,p390 --param stories=no-key`
- **Holding still** `spec tests/browser/stories.spec.ts -g "holds still"`
- **Topics** `spec tests/browser/stories.spec.ts -g "Topic|last name|pinned"`
- **Rows** `spec tests/browser/stories.spec.ts -g "steps through the Reader|nearer its own rows|after the title|after its sentence|right to left|wraps a long Feed name|keeps Save in one place|ends a row where Search ends|under the Standout note|shows a save made in the Reader"`
- **What it says** `unit tests/client/stories.test.tsx -t "Front page|Topics view|what Stories says of itself"`
- **Topics in the cell** `verify sweep --tag stories-cell --screens stories --cell open`
- **Loading** `spec tests/browser/loading.spec.ts -g "lands Stories"`
- **Overflow** `spec tests/browser/design-invariants.spec.ts -g "Stories"`
- Repeat the state sweep with `no-feeds`, `nothing`, `first-run`, `key-refused`, `out-of-credits`, `model-unavailable`, `no-answer`, `unusable-answer`, `unavailable`, `unreachable` and `loading`. Use the fixture OpenRouter for the journey.

## Watch for

Check multiple publishers below the fold in `stories.full.png`. Use in-app navigation to check a held page. Reloading discards the visit. Skip scroll-driven animations when waiting for motion to settle. Check row width separately with `--browser webkit`.
