# Design System

This file is the component and token contract for the client interface (ADR 0033).
Screens in `src/client/screens/` compose only the primitives exported from
`src/client/ui/index.ts` and never write raw form controls, Base UI imports, or
primitive CSS classes directly. Screen-by-screen behaviour lives in `docs/DESIGN.md`;
the interactive HTML showcase lives at `docs/design/system/index.html` and links these
same token, primitive and screen sheets rather than copying them.

## Tokens (`src/client/ui/tokens.css`)

| Group | Tokens | Contract |
| --- | --- | --- |
| Space | `--x-unit` (`12px`), `--x-quarter` (`3px`), `--x-half` / `--x-bleed` (`6px`), `--x-three-quarters` (`9px`) | Every spacing declaration uses tokens, never `px` literals. Toned surfaces bleed `--x-bleed` (`6px`) past their text on each side. |
| Type | `--x-size` (`0.8125rem`), `--x-line` (`1.125rem`), `--x-read`, `--x-read-leading`, `--x-code-line` (`1.25rem`), `--x-size-field` (`16px`) | Geist everywhere; Geist Mono only inside `.article-body`. Weight 500 only for the current place, the chosen `Options` word, the current Contents heading, and the Reader View title. Never uppercase or small-caps. |
| Colour | `--x-paper`, `--x-tone`, `--x-tone-deep`, `--x-ink`, `--x-grey`, `--x-wash`, `--x-wash-deep`, `--x-pink`, `--x-pink-ink` | OKLCH only, bound once with `light-dark()`. Ink ≥ 7:1, Grey ≥ 4.5:1, Rhythm names clamped to ≥ 4.5:1 on every ground. No borders, radii or shadows. |
| Motion | `--duration-press` (`140ms`), `--duration-enter` (`240ms`), `--duration-exit` (`180ms`), `--delay-waiting` (`400ms`), `--scale-press` (`0.96`), `--ease-out`, `--ease-drawer` | Asymmetric timing (enter 240ms, exit 180ms). Every pressable shrinks by `--scale-press` and nothing else; a pressed word must be `inline-block` or a flex item, since `transform` skips inline boxes. Never animate keyboard shortcuts (`/`, `j`, `k`, `Escape`). Under `prefers-reduced-motion: reduce`, spatial motion falls back to opacity fades or `0ms`. A screen changes at once and never waits for its content: what it loads lands with `x-lands` (an opacity fade over `--duration-enter`), the Reader View's title, excerpt and body also rising `--x-half`, and a loading note carries `x-waiting`, showing only after `--delay-waiting` (ADR 0035). `--x-paper` is set on `:root`, and a chosen Theme is applied before the first paint (ADR 0036). |

## Primitive Inventory (`src/client/ui/index.ts`)

Every exported symbol below is mechanically checked against `src/client/ui/index.ts`
by `tests/client/design-foundation.test.ts`.

| Export | Purpose | Notes & Mobile (`≤ 760px`) |
| --- | --- | --- |
| `Action` | Primary ink (or grey) button wrapping Base UI `Button` | Defaults `focusableWhenDisabled` to `true`; supports `busy` (`aria-busy` + disabled grey) and `:active` feedback inside `ActionRow`; pads tap targets on mobile. |
| `ActionLink` | Navigation or download link styled as an ink action word | Uses `RoutedLink` when `onNavigate` is passed, or `<a download>` for exports. |
| `ActionRow` | Horizontal group of adjacent actions | Enforces `24px` (`calc(var(--x-unit) * 2)`) column gap; never hand-space actions with spaces or `\u2003`. |
| `FileAction` | Native file picker presented as an action word | Visually hidden `<input type="file">` inside an underline-on-focus `<label>`. |
| `LinkAction` | Quiet grey/ink button styled as `.x-link` | Used for Reader View `Copy link` and `Contents` outline items; always underlines on `:focus-visible`. |
| `Options` | Single-selection word switch wrapping Base UI `ToggleGroup` | The chosen word is ink at weight 500, never colour alone. Supports `orientation="horizontal" \| "vertical"` and disabled options; pads tap targets on mobile. |
| `TextField` | Single-line toned input (text, url, search, password) | Bleeds `--x-bleed` horizontally; focus deepens to `--x-tone-deep` with a 1px ink foot; sets `16px` on coarse phones (ADR 0029). |
| `TextArea` | Multi-line toned input with `field-sizing: content` | Shares `.x-field` tone and focus-deepening contract. |
| `SelectField` | Native `<select>` on `--x-tone` | Same focus foot as `TextField`. Used for Timezone; keeps native mobile picker and `16px` phone sizing. |
| `PasswordField` | Labelled password field with `Show`/`Hide` and refusal line | `layout="ledger"` (default) is a `LedgerRow`, used by Change password; `layout="column"` is one toned bar of label, input and toggle, used by Sign in and Set up; it sits in a three-track grid (`max-content 1fr max-content`) and takes those tracks through `subgrid`, so stacked bars share a label column. The toggle stacks both words in one `.x-reveal` cell, so it keeps the wider width and the field never resizes. |
| `SubmitRow` | Busy-aware submit `Action` with a `role="status"` note | Takes the same `layout` as `PasswordField` it is paired with. |
| `Ledger` | `<header className="x-ledger">` top control/metadata block | Spaced `60px` (`5u`) on desktop, `36px` (`3u`) on mobile. |
| `LedgerRow` | Twelve-column label / main / side / end / actions ledger row | Pass `mobile="side"` for compact `5.5rem 1fr` phone rows; `end` hides on mobile while `actions` stays visible below; rows containing fields automatically pad `var(--x-half)`. |
| `Section` | Twelve-column sticky-labelled group (`x-day x-grid`) | Used for Digest days, Library months/Feeds, Feeds Rhythms, Feed days, and Search groups. |
| `Row` | Base subgrid row (`x-row`) with `main`, `feed`, and `end` slots | Composed by `ItemRow`, `FeedRow`, and Digest's `Fold` head. |
| `ItemRow` | Standard Feed Item row with `TitleLink`, optional `FeedLink` & snippet, `SaveAction`, and time | Supports `unsaved` (Library inline undo), highlighted `title`, and `snippet`. |
| `FeedRow` | Subscription row with Rhythm-tinted `FeedLink`, site domain, and 30-day item count | Accepts children for Feed Availability status and `Retry`. |
| `FoldToggle` | Firehose fold disclosure button inside a fold head or card | Renders count + latest title (folded) or `Fold` (open). |
| `Legend` | Sticky bottom column legend (`Day`, `Title`, `Feed`, `Time`, optional `Firehose`) | Only render when rows exist; hidden below `760px`. |
| `OlderDays` | Keyset pagination row (`Show older ...` / loading / retry) | Preserves keyboard focus while loading older pages. |
| `Notice` | Full-grid ledger status/feedback line (`x-notice`) | Pass `grey` for quiet empty states or `sticky` for save failures. A live Notice stays mounted and empty until it has something to say. |
| `InlineStatus` | Row-level `<p role="status">` feedback line | Always mounted; pass `message=""` while quiet so screen readers hear the line when it fills. Replaces ad-hoc status elements inside forms and rows. |
| `LoadFailure` | Calm `"can’t be reached"` / `"didn’t load"` message with `Retry` `Action` | Shared by every async screen state (ADR 0030). |
| `SaveAction` | Optimistic Save / Saved toggle wrapping Base UI `Toggle` | Drives the row/card/lane `scaleX()` pink wash sweep; pass `alwaysShown` in Reader View. Below `760px` only a pressed `Saved` shows in lists, beside its wash. |
| `ReportSaveFailure` | React context delivering save failure copy to the shell's sticky `Notice` | Provided once in `Shell`. |
| `withSaved` | Pure helper updating a Feed Item's `saved` flag in list state | Shared across Digest, Feed, and Search screens. |
| `RoutedLink` | Client-side anchor preserving modifier-key browser navigation | Foundation for `FeedLink`, `TitleLink`, `BackLink`, `ActionLink`, and TopBar places. |
| `FeedLink` | Rhythm-tinted link to a Feed screen | Sets `data-rhythm` and `dir="auto"`. |
| `TitleLink` | Link to a Feed Item's Reader View | Expands to full-row tap target on mobile (`≤ 760px`). |
| `BackLink` | Quiet grey return link reading Back, carrying `.x-back`; hidden on a phone, with the ledger label cell holding it | Returns to the history origin (ADR 0028). |
| `ExternalLink` | Outbound `<a target="_blank" rel="noopener noreferrer">` styled as `.x-link` | Supports `tone="ink" \| "grey"`. |
| `DayCalendar` | 5-week Digest date picker grid with volume shading | Keyboard navigable; today in weight 500, the shown date as an ink square, the focused date underlined. |
| `CadenceGrid` | 26-week Feed Cadence grid tinted by Rhythm | Reduces gap from `3px` to `2px` below `760px` to fit `320px`. Squares stay under 24px under 2.5.8's equivalent-control exception (ADR 0034). |
| `SubscriptionsContext` | Context sharing loaded Subscriptions and derived Rhythm map | Provided once in `Shell`. |
| `useRhythmOf` | Hook reading a Feed's `Rhythm` from `SubscriptionsContext` | Defaults to `'inactive'` when absent. |

## Mechanical Boundaries

1. **No Base UI outside `src/client/ui/`.** `biome.jsonc` forbids `@base-ui/react/*` imports under `src/client/screens/`.
2. **No raw form controls in `src/client/screens/`.** `tests/client/design-foundation.test.ts` fails on `<button`, `<input`, `<textarea`, or `<select` in any screen file.
3. **No raw primitive CSS classes in `src/client/screens/`.** Screens compose `src/client/ui/` primitives instead of writing `x-action`, `x-actions`, `x-field`, `x-select`, `x-ledger`, `x-ledger-row`, `x-day-label`, `x-rows`, `x-row`, `x-save`, `x-notice`, `x-older`, `x-legend`, `x-calendar`, `x-cadence`, `x-opt`, `x-words`, `x-choices`, `x-file`, `x-gate-control`, `x-gate-reason`, or `x-save-failure`.
4. **Hover, colour, scale, and motion invariants.** `tests/client/design-foundation.test.ts` checks OKLCH-only colour, contrast ratios, token-only spacing/type/motion, zero radii, zero capitals, `@media (hover: hover) and (pointer: fine)` on every `:hover` rule, two-way `x-` class coverage, and that every export in `src/client/ui/index.ts` is documented here.
