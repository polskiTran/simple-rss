---
name: verify-simple-rss
description: Drive simple-rss in a real browser to prove UI work, against sample data or a real server with a temporary database. Sweeps every screen across desktop, phone, 320px, 200% zoom and dark, with worst-case, ordinary and empty data, loading, failed and with the action cell open. Measures overflow, overlapping and cut-off text, contrast and broken words, captures screenshots, and lists what a change altered. Use after any change to src/client or styles, before saying UI work is done, or when asked to verify, check or prove a screen.
---

# Verify simple-rss

Four harnesses prove four different things. A change to how something looks needs the first. A change to what the app does needs the second, and whichever of the others covers it.

| Harness | Proves | Backend |
| --- | --- | --- |
| `scripts/verify.mjs` | How every screen renders across widths and themes | The dev mock, never a real server |
| `scripts/verify.mjs journey` and `live` | That a feature works for its reader: each step, a reload, and the rows it stored | A real service with a temporary database and fixture upstreams |
| `tests/browser` (Playwright) | What only a browser shows: geometry, focus, motion, cookies, scroll | A real service with fixture upstreams |
| `tests/client` (Vitest, jsdom) | What a screen says and does: states, failures, options, the way back | Stubbed answers |

The sweep cannot prove behaviour, because the mock stores nothing. jsdom supports a claim about behaviour, but never proves one alone. A spec cannot prove a screen looks right at 320px. Read [features/README.md](features/README.md), then the file for the feature you changed.

The first three run Playwright's own headless Chromium inside this machine. Do not swap in `agent-browser` for them: it drives Chrome on the host, which cannot reach `127.0.0.1:5199` here without a published port, shares the developer's real browser profile, and has no WebKit or per-target touch and mobile emulation. It is fine for poking at a screen by hand once a port is published; the evidence still comes from these three.

Paths below are from the repo root.

## The visual check

Do all of it for any change to how something looks.

1. `up`, then `doctor`.
2. Before you edit: `pass --tag before`.
3. Edit, then `pass --tag after`.
4. `compare --tags before,after`. Every capture it lists is one your change altered. A screen you didn't mean to change is a regression until you can explain it. A finding it lists is yours.
5. Open the listed captures one at a time, at full size, and answer the questions under [Look](#look).
6. Sweep what a pass leaves out and your change touches: `--hover`, `--focus`, `--rtl true`, `--browser webkit`, and the states of Stories.
7. Prove motion and anything that happens after a click with a spec.

| Question | What answers it |
| --- | --- |
| Does it fit, at every width? | `sweep` findings |
| Can it be read? | `sweep` findings for contrast, overlap, cut-off text and broken words |
| Did anything else change? | `compare` |
| Is it aligned, balanced and in keeping? | You, from the captures |
| Does it move well, and hold still when it should? | A spec, or a probe |

## The behaviour check

Do all of it for any change to what the app does.

1. `journey --feature <name>`, with the name of the feature file, such as `saving`. It passes before and after your change.
2. `live`, then drive the behaviour you changed as its reader would, from the way in that the feature file gives. Capture before and after the action.
3. Reload, and check that what should last did. Read what was stored with `rows`.
4. If no journey covers what you changed, extend the feature's journey in `tests/browser/journeys.spec.ts`. A new feature file needs a new journey, or `recipes` fails.

## Launch

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs up
```

Starts a private Vite on `127.0.0.1:5199` with no proxy and its own dependency cache. Prints `ready` once a browser has rendered the Digest, about 3s warm and up to 60s cold. It waits for a rendered screen, not for the port to answer, because on a cold cache Vite reloads the page once while it optimises dependencies. It needs no `.env`, no database and no server.

Never drive 5173, 5174 or 8080. Those are the developer's own `pnpm dev` (Vite takes 5174 when 5173 is busy), with their real Feeds and session. Vite's proxy forwards anything unmocked to 8080, which is why this instance has none.

**A real installation.** Builds the client apart from `dist/` and starts the real server on port 5198 with a new temporary database, so nothing you do there matters. Feeds, articles and OpenRouter are the fixtures in `tests/support/installation-service.ts`: no request leaves the machine.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs live
```

It is ready in about 6 seconds, claimed, with seven Feeds and a sorting of Stories, and prints its address, password, setup secret and the addresses of its Feeds. `--fresh true` leaves it unclaimed and empty. Running it again starts over, and is how you pick up an edit.

## Doctor

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs doctor
```

Read-only. Run it first, and again whenever a result looks wrong. It checks what is running, `up`, `live` or both. It confirms the instance is ours, serves this checkout, cannot reach a real server, has memory for a browser, and can start one. It also prints the branch, commit and changed file count. Exit 1 means do not trust anything the instance tells you. Under 1GB free, stop and wait: other sessions share this machine, and browser runs fail with timeouts that look like app bugs.

## Drive

**Pass.** Six sweeps under one tag: `worst` at every target, and `typical`, `empty`, `loading`, `failed` and `cell` at `d1440`, `d1025` and `p320`. It takes about 3 minutes, so run it in the background, or narrow it with `--screens` and `--targets`.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs pass --tag <name>
```

**Render sweep.** One of those, with any flag below. Each page loads the checkout's current code, so an edit needs no restart.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs sweep --tag <name>
```

| Flag | Values | Default |
| --- | --- | --- |
| `--tag` | Evidence folder name | `run` |
| `--targets` | `d1440`, `d1180`, `d1025` (dark), `t1024` (dark), `t820` (portrait tablets, touch), `p390`, `p320` (dark), `z200` (200% zoom) | all |
| `--screens` | `digest`, `columns` and `stories` (its other Layouts), `lane` (its Firehose Feed Items in the Lane), `feeds`, `saved` (the Library), `feed`, `settings` (its Reading page), `settings-stories`, `settings-export`, `settings-account`, `search`, `search-feed` (a search inside one Feed), `reader`, `setup`, `sign-in`, `unanswered` | all |
| `--data` | `worst`, `typical` (an ordinary day, for judging how a screen looks), `one`, `empty`, `huge` | `worst` |
| `--param` | A URL parameter added to every screen's address, repeatable. `stories=<state>` opens a state of Stories, listed in [features/stories.md](features/stories.md) | none |
| `--reads` | `held` keeps every read waiting, to show the loading state; `failed` answers each with a server error | answered |
| `--hover`, `--focus` | A selector. Hovers or focuses the first match on each screen, such as `.x-row` or `main .x-title` | none |
| `--css` | Rules added to every page, to try a value before writing it | none |
| `--browser` | `chromium`, `webkit` | `chromium` |
| `--rtl` | `true` mirrors the page | off |
| `--cell` | `open` presses each screen's action cell star and captures the arms once they settle | closed |

The targets are the widths where layout bugs have turned up: both sides of the 1024px layout break (`d1025` and `t1024`), portrait tablets, a phone, the narrowest phone and 200% zoom. `t1024`, `t820`, `p390` and `p320` run as a mobile browser, with touch and overlay scrollbars, so `scrollbar-gutter` reserves no width there.

`--browser webkit` is the nearest thing to Safari here. It needs `pnpm exec playwright install --with-deps webkit` once, which asks for `sudo`: without the system libraries it downloads but does not start. `doctor` starts each browser and says when WebKit can't.

`reader` opens the Digest's first Feed Item and waits for its body. Each screen waits for running animations to finish before its screenshot. `--data empty` skips `feed`, `search-feed` and `reader`, which need a Feed Item.

It exits 1 on any finding: sideways scrolling, an open cell's arm past the screen edge, off its gel or spilling past its padding, an element past the screen edge, a word broken across lines, the other Feeds of a Story cut off, text cut off without an ellipsis, two pieces of text overlapping, text under 4.5:1 contrast (3:1 when large), a screen still loading after its reads failed, a page error, a mocked screen calling an unanswered API, or a top bar whose box or search line moves between screens. Numbers in `metrics.json` are raw. Never round them to compare.

A page taller than its viewport gets a second capture, `<screen>.full.png`, down to 8000px. Look at it for anything below the fold. The star and other pinned parts sit where they were in the first viewport, or at the end of the page, so judge those from `<screen>.png`. An open cell has no full capture.

The contrast check reads background colours only, so it is wrong over an image, and it skips a page dimmed by an open cell. The overlap check skips pinned parts and the action cell. No check reports alignment, spacing or hierarchy.

### Look

Open each capture itself. A `sheet` of several desktop screens shrinks them until defects disappear, so use it for a first glance and for before beside after. For each capture, say:

- What is loaded, what is still loading, and what looks wrong.
- Whether edges line up with the columns above and below them, including the top bar and the legend.
- Whether the gaps between groups are larger than the gaps inside them.
- Whether the first thing you notice is the thing that matters most there.
- Whether it matches the same part on the other screens: the same weight, colour, underline and case.
- Whether `typical` looks good, not only whether `worst` survives.

**Before and after.** Capture before you edit, so you reproduce the problem with the data that shows it.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs sweep --tag before --screens search --targets d1180
```

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs sheet --tags before,after --target d1180 --screens search,feeds
```

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs compare --tags before,after
```

`compare` lists every capture that changed, how much and where, and the findings only the second tag has. It exits 1 on a new finding. It takes sweeps and passes alike. It ignores the star's own box, because its rendering varies, so check a change to the star by eye. If the edit is already in, sweep `before` from a `git worktree` of `HEAD`, with `down` between the two, and copy its folder over.

`sheet` prints `identical:` when two captures match byte for byte. That means your change is not live or does not reach that screen. Stop and find out why before reading anything into the images.

**Journeys.** One for each feature file. Each starts its own real service, does what a reader would, and checks what lasted: after a reload, in the database, or both. It builds the client first, apart from `dist/`, runs up to three at once, takes about a minute for all of them, and captures every step in `.temp/verify/journeys/<feature>/`. Look at them. Rerun a failure alone with `--feature` before you believe it.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs journey --feature saving,reader
```

**By hand, on a real server.** With `live` up, write a probe in `.temp/verify/`. `openLive` opens the app signed in and takes any Playwright context option, such as `viewport` or `colorScheme`.

```js
import { openLive } from '../../.claude/skills/verify-simple-rss/scripts/live.mjs'

const { page, installation, capture, stored, close } = await openLive({ tag: 'my-change' })
await capture('before')
await page.locator('.x-row').first().hover()
await page.getByRole('button', { name: /^Save / }).first().click()
await page.getByRole('button', { name: /^Saved / }).first().waitFor()
await page.reload()
await capture('after')
console.log(stored('SELECT * FROM library_items'))
await close()
```

`rows` asks the same database from the shell. It can only read.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs rows "SELECT * FROM subscriptions"
```

**User paths.** Build first, because these specs run against `dist/client`. Run one worker and log to a file.

```bash
pnpm build:client > .temp/verify/build.log 2>&1
```

```bash
pnpm exec playwright test tests/browser/search.spec.ts --workers=1 -g "marks the words the index matched" > .temp/verify/spec.log 2>&1
```

Parallel workers once failed 39 of 121 tests on this machine at setup, while the same tests passed serially. A failure in a parallel run proves nothing. The whole suite runs serially in about 6 minutes. While you iterate, run only the specs you touched with `-g`. Run the whole suite once, in the background, when the change is done.

**Screen behaviour.** Most states, failures and options are pinned in jsdom, not in a browser.

```bash
pnpm exec vitest run --project client tests/client/search.test.tsx -t "ranks by newest"
```

**Recipes.** After renaming, moving or deleting a test, or editing the feature map, check that every `spec` and `unit` recipe in it still names a test, and that every feature file has a journey. It needs no instance, and exits 1 on any that don't. `pnpm lint` runs it.

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs recipes
```

**Probes on the mock.** A one-off Playwright script lives under `.temp/verify/`, imports from `@playwright/test`, and passes `?data=worst`, `typical`, `one`, `huge` or `empty` on every address. Without it the mock sends API calls to a real server, which this instance doesn't have.

**Layout shift.** `--reads held` shows each placeholder, and `compare` cannot say whether it matches what replaces it. That needs a probe. `page.route()` cannot hold the mock's answers, because the mock replaces `window.fetch` in the page. Hold one with an `addInitScript` that defines `window.fetch` as a getter returning a wrapper, starting from `let inner = window.fetch`, and a setter that updates `inner`; the wrapper awaits a release before calling `inner`. Capture the frame before the placeholder fades in, the held placeholder, each read finishing in every order, and the settled screen, at p390 and d1440. Compare each placeholder block's box with the box that replaces it. Pin what you fix in `tests/browser/loading.spec.ts`, whose `held()` holds reads against the real service. This replaces `fix-layout-shift`'s `shifts.cjs` here.

## Evidence

Everything lands in `.temp/verify/`, which is gitignored and survives `down`. A sweep writes `<tag>/<target>/<screen>.png`, `<screen>.full.png` for a taller page, and `<tag>/metrics.json`. `sheet` writes `sheet-<tags>-<target>.png`. `journey` and `openLive` write numbered steps under their tag.

Before reporting UI work as done:

- Do [the visual check](#the-visual-check), with every target for the screens you touched, plus every screen that uses a component you changed. `FeedRow` alone appears on Feeds and Search, and `ItemRow` on the Digest, Stories, a Feed, the Library and Search.
- Look at the screenshots, loading states included, before you check any number. For each one, say what looks loaded, what looks still loading, and what looks wrong. A clean sweep says nothing about whether the result looks good, and a screenshot read only to confirm a measurement passes obvious defects.
- Show a new layout test failing on the old code, not only passing on the new. Write the test before the fix and keep its failing log. If the fix is already in, build the old code in a `git worktree` of `HEAD`. Never stash or check out files in this tree: it is the developer's working copy, and their running `pnpm dev` would reload onto the old code.
- For a change to what the app does, do [the behaviour check](#the-behaviour-check), and give the captures and the rows.
- Prove a state change with a spec: hover, focus, click then pointer away, keyboard, and geometry before and after a toggle. Screenshots of a resting page miss all of these.
- Give the `compare` output: what changed, and that nothing else did.
- Name what you did not check as `Not verified`. Real Feeds, real phones and Safari are not covered unless you ran them. `Not verified` is for what you could not check. A flaw you saw on a screen you changed is unfinished work: fix it or ask about it, but don't list it as a limit.

## Cleanup

```bash
node .claude/skills/verify-simple-rss/scripts/verify.mjs down
```

Stops only the process groups `up` and `live` started, after checking their command lines. Removes `.temp/verify/.run`, with the temporary database, and keeps the evidence. If you interrupted a test run, find leftover workers by their working directory and parent process, and kill only those. Never kill by process name: other sessions run Vite and Vitest here too.

## What the checks exist to catch

Each of these happened in a real session:

- A title measured `120` after rounding was really `120.39`, and only an exact comparison showed it.
- A desktop fix made phones worse. The strip left the name 111px at 320px, and only a 320px sweep showed it.
- `Save` stayed visible after a click because `:focus-within` matches mouse focus. No resting screenshot shows that.
- Show all and Show less moved titles by 15px. Only measuring before and after the toggle shows that.
- A check that needed data the mock lacks was skipped by hand. The dev mock now answers Search from its own Feeds.
- A Feed title broke `konsekwencjach` at 320px only because the phone targets drew a desktop scrollbar, which `scrollbar-gutter: stable` kept 15px for. Phones overlay their scrollbars, so the phone targets now emulate a mobile browser.
- Half the browser suite moved to jsdom, and 23 of the feature map’s 47 recipes went on naming tests that were gone. Those joined to a live title with `|` still passed. `recipes` now fails on them.
- Three app bugs sat unseen because the sweep never opened the screen or state that shows them: times printed over the Lane at 820px, a scoped search that scrolled sideways, and Feeds loading for ever after its read failed.
- Eight browser tests failed on fixed code because `dist/client` was an old build. `journey` and `live` build first.
- The first Reader screenshot showed only the summary, because the body arrives later. The sweep now waits for the body.
