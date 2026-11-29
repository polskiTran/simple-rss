# Top bar

One row at the top of every screen: Digest, Library and Feeds in the label columns, the current one at weight 500; the search line in the main columns; Settings at the end. It holds still when a reader changes screens. Screens have no visible page title, only a visually hidden `h1`.

## Sub-features

- `bar-still` keeps the bar's box and the search line in one place on every screen.
- `bar-phone` puts the places and Settings on the first line and the search line on its own below 760px.
- `bar-prompt` names the Search Scope in the search line's prompt: your reading, saves, feeds, or this feed.
- `bar-slash` focuses the search line on `/`, except while another field has focus.
- `bar-focus` takes Tab in the order it shows its controls, and underlines the current place under keyboard focus.

## How to get to it (user POV)

- Open any screen. The bar is the first row.
- Press `/` outside a field.

## Driving it with verify and spec

Preconditions:

- The baseline holds, with no `--param` left over from a prototype.

- **Still.** Run `verify sweep --tag bar`. No `top bar moves` finding. Each target's `bar` values in `metrics.json` match exactly across all seven screens.
- **Inside the screen.** Run `spec tests/browser/top-bar.spec.ts`. It passes, including 320px.
- **Prompt and slash.** Run `spec tests/browser/search.spec.ts -g "stays in the top bar on every screen|takes slash focus"`. Both pass.
- **Phone zoom.** Run `spec tests/browser/digest.spec.ts -g "focuses the search line at a size iOS does not zoom"`. It passes.
- **Proof.** Keep the tag's `metrics.json`, and look at `bar/p320/settings.png` for the two-line bar.

## Gotchas

- The bar check compares the bar's box and the search line, not each place. The current place is set at 500, so it is a pixel or two wider than at 400 and its neighbours move by that much between screens. That is known, not a finding.
- Sign-in and Setup have no top bar. The mock is always signed in, so route `/api/auth/status` in a spec to see them.
