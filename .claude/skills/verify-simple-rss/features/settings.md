# Settings

One ledger: Theme, Timezone, Export, Account and the version. Change password opens its lines below the Account row.

## Sub-features

- `settings-theme` pins System, Light or Dark on this device, surviving a reload.
- `settings-timezone` sets the installation timezone with the platform's own select, which recasts the Digest's days.
- `settings-export` downloads the Subscriptions as OPML or everything as JSON.
- `settings-password` changes the password, refusing an empty or mismatched line on that line, and signs out every device.
- `settings-sign-out` signs out to the sign-in screen.

## How to get to it (user POV)

- Choose Settings at the end of the top bar.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Timezone, password and sign-out paths boot their own service.

- **Render.** Run `verify sweep --tag settings --screens settings`. No findings at any target.
- **Fits.** Run `spec tests/browser/settings.spec.ts`. Both pass, at phone width and 320px.
- **Theme.** Run `spec tests/browser/digest.spec.ts -g "pin dark on a light device|follows a dark device"`. Both pass.
- **Timezone.** Run `spec tests/browser/digest.spec.ts -g "changing the installation timezone"`. It passes.
- **Sign out.** Run `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"`. It passes.
- **Proof.** Look at `settings/p320/settings.png` for the timezone select inside the page.

## Gotchas

- The mock answers only reading settings. Saving a timezone, the exports, changing the password and signing out all fail against it.
- No spec covers the exports or a successful password change in the browser.
