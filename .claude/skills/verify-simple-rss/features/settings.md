# Settings

- Choose Settings at the end of the top bar, then a page.
- From Stories without a key, or with one OpenRouter refused, Settings leads to the Stories page.

## Checks

- **Journey** `verify journey --feature settings`
- **Render** `verify sweep --tag settings --screens settings,settings-stories,settings-export,settings-account`
- **Fits and Theme before load** `spec tests/browser/settings.spec.ts`
- **Marked at rest** `spec tests/browser/design-invariants.spec.ts -g "in Settings"`
- **Theme** `spec tests/browser/digest.spec.ts -g "pin dark on a light device"`
- **Timezone** `unit tests/client/settings.test.tsx -t "the Settings timezone"`
- **Export and password** `unit tests/client/settings.test.tsx tests/client/authentication.test.tsx -t "the Settings export actions|the password|the current password"`
- **Sign out** `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"`

## Watch for

Use the mock for layout and a temporary installation for writes and exports. Try a timezone change that moves a Feed Item across midnight.
