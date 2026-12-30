# Signing in

- Open a new installation, or open a claimed one without a session.
- Choose Sign out on the Account page of Settings.

## Checks

- **Journey** `verify journey --feature signing-in`
- **Render** `verify sweep --tag gate --screens setup,sign-in,unanswered`
- **Claim** `spec tests/browser/authentication.spec.ts`
- **Sign in** `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"`
- **Refusals** `unit tests/client/authentication.test.tsx`

## Watch for

The sweep substitutes an access check. Exercise submissions and refusals against the temporary installation.
