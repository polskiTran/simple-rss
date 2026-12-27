# Signing in

The screens before the reader, without a top bar. An installation nobody has claimed asks for its setup secret and a password twice. A claimed one asks for the password. Without an answer from the server, the screen says so and offers Retry.

## Sub-features

- `gate-setup` claims the installation and opens the reader. It refuses an empty secret, a password too short or too long, and a mismatched confirmation, each on its own field, and says what the deployment must set when its secret is missing.
- `gate-sign-in` asks only for the password, refuses a wrong one on its field and clears it, and says how long to wait when attempts are limited.
- `gate-unanswered` says Can’t reach simple or simple isn’t available, retries by itself, and offers Retry.
- `gate-ended` returns to Sign in when a session ends between requests.

## How to get to it (user POV)

- Open a new installation, or open a claimed one without a session.
- Choose Sign out on the Account page of Settings.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Specs boot an unclaimed service.

- **Journey.** Run `verify journey --feature signing-in`. It passes: it claims, reloads, refuses a wrong password on a second device, signs that one in and out, and leaves the first signed in. Look at its captures.
- **Render.** Run `verify sweep --tag gate --screens setup,sign-in,unanswered`. No findings at any target.
- **Claim.** Run `spec tests/browser/authentication.spec.ts`. All pass, including the session cookie and requests from another origin.
- **Sign in.** Run `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"`. It passes, with a wrong password first.
- **Refusals.** Run `unit tests/client/authentication.test.tsx`. All pass.
- **Proof.** Look at `gate/p320/setup.png` and `gate/d1440/sign-in.png`.

## Gotchas

- The dev mock is always signed in. The sweep answers the access check itself for these screens, so submitting a form there proves nothing.
- The sweep shows each form at rest. A refusal under a field needs a spec or a probe.
