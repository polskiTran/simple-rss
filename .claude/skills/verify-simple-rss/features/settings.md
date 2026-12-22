# Settings

One ledger: Theme, Timezone, Stories, Export, Account and Version. Add a key, Replace and Remove open their lines below the Stories row, and Change password opens its lines below the Account row.

## Sub-features

- `settings-theme` pins System, Light or Dark on this device, surviving a reload.
- `settings-timezone` sets the installation timezone with the platform's own select, which recasts the Digest's days. A failed save puts the old timezone back and says why on its line.
- `settings-stories` holds the OpenRouter key and model. Both are checked at OpenRouter before they are saved, and a refusal shows beside its field. After a save only the key's last four characters show. Replace keeps the stored key when the key is left empty. Remove asks first.
- `settings-export` downloads the Subscriptions as OPML or everything as JSON.
- `settings-password` opens Current password, New password and Confirm new password. It refuses an empty current password, a new one too short or too long, a mismatched confirmation, and a wrong current password, each on its own line, and signs out every device when it works.
- `settings-sign-out` signs out to the sign-in screen, saying Signing out while it works and a line when it fails.
- `settings-version` names the running version.

## How to get to it (user POV)

- Choose Settings at the end of the top bar.

## Driving it with verify and spec

Preconditions:

- The baseline holds. Timezone, password and sign-out paths boot their own service.

- **Render.** Run `verify sweep --tag settings --screens settings`. No findings at any target.
- **Fits and Theme before load.** Run `spec tests/browser/settings.spec.ts`. All pass: the timezone select inside the page at 320px, a refused OpenRouter key explained clear of its field and an accepted one saved, and the chosen Theme painted before the app arrives.
- **Theme.** Run `spec tests/browser/digest.spec.ts -g "pin dark on a light device|follows a dark device"`. Both pass. The second checks only System, without opening Settings.
- **Timezone.** Run `spec tests/browser/digest.spec.ts -g "changing the installation timezone"`. It passes.
- **Sign out.** Run `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"`. It passes.
- **Proof.** Look at `settings/p320/settings.png` for the timezone select inside the page.

## Gotchas

- The mock answers only reading settings. `--data empty` shows no OpenRouter key and every other dataset shows one. Saving a timezone, saving or removing the key, the exports, changing the password and signing out all fail against it.
- No spec covers the exports or a successful password change in the browser.
