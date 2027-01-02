---
version: alpha
name: Simple RSS
description: Visual guidance for a single-user RSS reader. The client defines the tokens and components.
omitted: [colors, typography, spacing, rounded, motion, components]
---

## Overview

After a week away, a reader should be able to open today's Digest without feeling a week behind. The ledger gives each title a place alongside its publisher and time. Publishing more often needn't make a Feed look more important.

## Colors

Against neutral ink and paper, a Feed's colour conveys its Rhythm. Even an Inactive Feed can be available. A pink wash marks a saved Feed Item. In long passages an underline alone was easy to miss, so links use blue to stand out without suggesting a save. On the ledger, red is kept for confirming a removal, not error copy or the button that opens it. Both themes share these roles in `@src/client/ui/tokens.css`.

## Typography

Upright titles and italic model text distinguish the publisher's words from short model-written lines without repeating a badge on every row. Longer multi-sentence model prose stays upright for readability instead of slanting whole paragraphs, relying on the page legend for attribution. The spoken label in `@src/client/ui/topic.tsx` makes the row distinction audible.

In Reader View, limit the line length and increase line spacing for sustained reading. Inside the article, italics carry the publisher's emphasis. See `@src/client/screens/screens.css`.

## Layout

Group rows with space and align titles along one edge. A day or Topic can label many rows from the margin. A new screen reserves the space its rows will take, because a loading note that turned into a screen of rows made every load jump. On phones, moving the heading above the group and the attribution below the title gives long titles room to wrap. See `@src/client/ui/primitives.css`.

## Motion

A fade on every step through Feed Items interrupts reading. The action cell opens less often. Seeing its arms unfold from the star helps readers find those options again. Keyboard shortcuts elsewhere do not animate.

## Components

Save belongs with the Feed Item it affects. A layout choice affects the whole view and belongs in the action cell. Its pink star and recessed controls in `@src/client/ui/cell.css` stand apart from the flat ledger. Both use the primitives in `@src/client/ui/index.ts`.

Permanent rows of options pushed the first Feed Item down on every visit, so they moved into the action cell at the cost of an extra press. The Stories lens switch in `@src/client/screens/stories-layout.tsx` stays inline below the shared Overview because readers flip between both views within one visit and it leaves the Overview at the top of the screen. Controls inside the cell pair icons with short captions so readers scan by shape rather than prose, while sustained forms open on the ledger to avoid mobile keyboard collisions and cramped previews. In Settings the choices are the content; they stay on pages of labelled fields because forms that opened between rows pushed other settings out of view, and the star stays in the corner so every loaded signed-in screen shares the same landmark.

A bare word did not read as something to press, so `@src/client/ui/action.tsx` marks every ledger action at rest. Fill only the action that commits a form or removal, so the eye finds it first; keep `underlined` for actions inside a sentence or a group's inline disclosure, where a box would interrupt reading, and `tonal` for standalone and secondary buttons.

Base UI supplies keyboard and focus behaviour. Native controls stay where a phone's own picker is better, as with timezones and files.

The Cadence squares are smaller than the WCAG 2.5.8 target size so the whole Cadence fits on a phone. That relies on the same screen listing Feed Items by day. If the list goes, the squares need more room.

Give delayed results a place on the page where readers can find them again. There are no toast or tooltip components. The status line in `@src/client/ui/feedback.tsx` also announces them to screen readers. A failed-sort notice above the Overview pushed the page 84px below its skeleton (1 January 2027, at 1440px and at 390px with a two-line message), so it takes the line that otherwise says when Stories were sorted. Keep it to one short sentence and an action or retry time.
