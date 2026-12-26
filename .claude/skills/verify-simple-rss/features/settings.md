# Settings

Four pages, one shown at a time and each at its own address: Reading (Theme and Timezone) at `/settings`, then Stories, Export and Account under it. The version stands beside them. Every form is open from the start, and nothing on a page moves when a field is refused, a key is saved, or a removal is asked about.

## Sub-features

- `settings-theme` pins System, Light or Dark on this device, surviving a reload.
- `settings-timezone` sets the installation timezone with the platform's own select, which recasts the Digest's days. A failed save puts the old timezone back and says why on its line.
- `settings-stories` holds the OpenRouter key and model. Both are checked at OpenRouter before they are saved, and a refusal shows beside its field. After a save only the key's last four characters show. Leaving the key empty keeps the stored one. Remove key asks first, in the place of Check and save.
- `settings-export` downloads the Subscriptions as OPML or everything as JSON.
- `settings-password` holds Current password, New password and Confirm new password. It refuses an empty current password, a new one too short or too long, a mismatched confirmation, and a wrong current password, each on its own line, and signs out every device when it works.
- `settings-sign-out` signs out to the sign-in screen, saying Signing out while it works and a line when it fails.
- `settings-version` names the running version.

## How to get to it (user POV)

- Choose Settings at the end of the top bar, then a page.
- From Stories without a key, or with one OpenRouter refused, Settings leads to the Stories page.

## Driving it with verify and spec

Preconditions:

- The baseline holds. The sign-out path boots its own service.

- **Journey.** Run `verify journey --feature settings`. It passes: it changes the timezone and sees the Digest's times follow, downloads both exports, and changes the password. Look at its captures.
- **Render.** Run `verify sweep --tag settings --screens settings,settings-stories,settings-export,settings-account`. No findings at any target.
- **Fits and Theme before load.** Run `spec tests/browser/settings.spec.ts`. All pass: the timezone select inside the page at 320px, a refused OpenRouter key explained clear of its field and an accepted one saved, the pages holding still at three widths, and the chosen Theme painted before the app arrives.
- **Marked at rest.** Run `spec tests/browser/design-invariants.spec.ts -g "in Settings"`. All pass: controls on the same two edges, every action underlined or filled, and outlines when colours are forced.
- **Theme.** Run `spec tests/browser/digest.spec.ts -g "pin dark on a light device"`. It passes, including back to System.
- **Timezone.** Run `unit tests/client/settings.test.tsx -t "the Settings timezone"`. All pass, against stubbed answers.
- **Export and password.** Run `unit tests/client/settings.test.tsx tests/client/authentication.test.tsx -t "the Settings export actions|the password|the current password"`. All pass.
- **Sign out.** Run `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"`. It passes.
- **Proof.** Look at `settings/p320/settings.png` for the timezone select inside the page.

## Gotchas

- The mock answers only reading settings. `--data empty` shows no OpenRouter key and every other dataset shows one. Saving a timezone, saving or removing the key, the exports, changing the password and signing out all fail against it.
- The journey follows a timezone change into the times of the Digest's rows, not across midnight into another day.
