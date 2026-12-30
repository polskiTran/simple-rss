---
name: verify-simple-rss
description: Inspect Simple RSS screens with Playwright, compare renders and exercise features against a temporary installation.
---

# Verify Simple RSS

Never drive ports 5173, 5174 or 8080. Those can reach the developer's Feeds and Session. Use the project's Playwright browsers and a harness you started in this checkout. Install Chromium with `pnpm exec playwright install --with-deps chromium` if missing.

From the repo root, use this function for the [feature recipes](features/README.md).

```sh
verify() { node .claude/skills/verify-simple-rss/scripts/verify.mjs "$@"; }
```

## Inspect a change

For layout, start the mock with `verify up` on 127.0.0.1 port 5199, then run `verify doctor`. Resolve failures before trusting the results. Capture the affected screens before and after editing. Include other screens that share a changed primitive.

```sh
verify pass --tag before --screens search,search-feed,feeds
verify pass --tag after --screens search,search-feed,feeds
verify compare --tags before,after
```

A pass includes ordinary, worst-case, empty, loading, failed and open action cell states. Omit `--screens` to cover everything. For a single case use `verify sweep --tag detail --screens search --data typical --targets d1180,p320`. See `scripts/verify.mjs` `SCREENS` and `scripts/verify.mjs` `TARGETS` for the names. Use `--reads held` or `--reads failed` for pending or failed reads. For interactions use `--hover` or `--focus` with a selector. For direction or engine differences use `--rtl true` or `--browser webkit`.

Open the changed captures at full size in `.temp/verify/<tag>/`. Judge alignment, spacing and reading order with ordinary content and wrapping with long content. Check pinned elements in the viewport image and below the fold in the full image. The comparison ignores the star's box. Contrast measurements miss images and dimmed pages. Inspect those by eye.

For motion, focus, layout shift and scroll, exercise the transition in a browser spec. A settled capture misses intermediate frames. The mock replaces `window.fetch`, so use `tests/browser/loading.spec.ts` for control over individual responses. Keep experimental files under `.temp/verify/`. Never reset or stash the developer's changes to capture a baseline.

## Exercise behaviour

Run `verify journey --feature saving` with the relevant feature name. It builds its own client and runs a real service with fixture upstreams. Inspect captures under `.temp/verify/journeys/`. A sweep against the mock cannot establish persistence. Add missing paths to `tests/browser/journeys.spec.ts`.

For manual checks use `verify live` on port 5198. It starts over with a temporary database each time. Use `--fresh true` for setup. Run `verify doctor` and use a Playwright probe under `.temp/verify/`.

```js
import { openLive } from '../../.claude/skills/verify-simple-rss/scripts/live.mjs'

const { page, capture, stored, close } = await openLive({ tag: 'save' })
try {
  await page.locator('.x-row').first().hover()
  await page.getByRole('button', { name: /^Save / }).first().click()
  await page.getByRole('button', { name: /^Saved / }).first().waitFor()
  await page.reload()
  await capture('reloaded')
  console.log(stored('SELECT * FROM library_items'))
} finally {
  await close()
}
```

Inspect stored state with `verify rows "SELECT * FROM subscriptions"`. Report the paths checked, findings and gaps. Stop your harness with `verify down`. It removes the temporary installation and keeps the captures.
