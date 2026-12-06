# Top bar

One row at the top of every screen: Digest, Library and Feeds in the label columns, the current one at weight 500; the search line in the main columns; Settings at the end. It holds still when a reader changes screens. The Digest, Library, Feeds and Settings title themselves with a visually hidden `h1`; the Reader View, Search results and a Feed show theirs.

## Sub-features

- `bar-still` keeps the bar's box and the search line in one place on every screen.
- `bar-phone` puts the places and Settings on the first line and the search line on its own at 760px and narrower. Between 761 and 1024px the places and the search line take narrower columns on one line.
- `bar-prompt` names the Search Scope in the search line's prompt: Search your reading (also on the Reader View and Settings), your saves, your Feeds, or this Feed.
- `bar-slash` focuses the search line on `/`, except while another field has focus or a dialog is open.
- `bar-place` marks the current place: a Feed lights Feeds, a Reader View lights the place it was opened from (Digest when opened from search results), and a search lights the place its scope belongs to.
- `bar-focus` takes Tab in the order it shows its controls, and underlines the current place under keyboard focus.

## How to get to it (user POV)

- Open any screen. The bar is the first row.
- Press `/` outside a field.

## Driving it with verify and spec

Preconditions:

- The baseline holds.

- **Still.** Run `verify sweep --tag bar`. Every sweep runs this check; the tag only names the folder. No `top bar moves` finding. Each target's `bar` values in `metrics.json` match exactly across all seven screens.
- **Inside the screen.** Run `spec tests/browser/top-bar.spec.ts`. It passes, including 320px.
- **Prompt and slash.** Run `spec tests/browser/search.spec.ts -g "stays in the top bar on every screen|takes slash focus|scopes itself to the opened Feed"`. All pass; the last is the only one that checks Search this Feed.
- **Phone zoom.** Run `spec tests/browser/digest.spec.ts -g "focuses the search line at a size iOS does not zoom"`. It passes.
- **Proof.** Keep the tag's `metrics.json`, and look at `bar/p320/settings.png` for the two-line bar and `bar/d1025/digest.png` for the 761 to 1024px columns.

## Gotchas

- The bar check compares the bar's box and the search line, not each place. The current place is set at 500, so it is a pixel or two wider than at 400 and its neighbours move by that much between screens. That is known, not a finding.
- Sign-in and Setup have no top bar. The mock is always signed in, so the sweep never shows them. Specs boot an unclaimed service and pass through Setup on the way in, and `spec tests/browser/screens.spec.ts -g "signing out leads to its own sign-in screen"` shows Sign-in.
- No spec covers `/` while a dialog is open, or the current place on a Reader View opened from search results. Check them by hand.
