# Design

The client's interface is one ledger on a twelve-column grid (ADR 0033). Its
tokens and primitives live in `src/client/ui/` (`tokens.css`, `primitives.css`,
`cell.css` and `index.ts`, documented in `docs/DESIGN_SYSTEM.md`); screen-specific layouts live in
`src/client/screens/screens.css`, and `src/client/styles.css` adds only the
fonts, the Tailwind base Streamdown's code blocks need, and the Appearance
switch. The screens were ported from the
prototype at `docs/design/prototype/index.html`, opened from disk with data
exported by `docs/design/prototype/export-dev-data.mjs` into `.data/`; the
prototype is a design reference, never served and outside
the build. When this file and the stylesheets disagree, the stylesheets are what
ship, and a change that improves the product changes both.

## System

- **Type.** Geist at 13px on an 18px line, everywhere but the Reader View's
  title and body, which set 17px on 28px (15/25 and 19/31 under Text size).
  Weight 500 marks the current place, the chosen word of a choice, the current
  Contents heading and the Reader View's title; inside an article the publisher's
  headings take 600 and bold 700 (ADR 0039). Nothing is set in capitals. Code is Geist Mono. Type is set in rem, so these are the
  sizes at the browser's default text size and they grow with it; spacing
  stays on the 12px unit, and a phone's fields keep their 16px (ADR 0029).
- **Grid.** Twelve flush columns with a 12px gutter and a 12px page inset, no
  maximum width. A row is label (columns 1–2), main (3–8), side (9–10) and end
  (11–12). Below 760px every column spans the page.
- **Space.** Every gap is a step of the 12px unit: a quarter (3px), a half
  (6px), three quarters (9px) or whole units. A toned surface, whether a row,
  a fold, a field or a Lane card, bleeds half a unit past its text on each side.
- **Controls.** Choices are words in a row, the chosen one in ink at weight 500
  and the rest grey, so the choice never rests on colour alone; actions are ink words (`x-action`) 24px apart; fields sit on the page tone. A
  screen's options and actions live in its action cell (ADR 0037), never in
  rows of its ledger; the ledger keeps what the screen says. Every
  link and word underlines under keyboard focus, titles and places included; a
  focused field or select deepens its tone and takes a 1px ink line along its
  foot, and the Day calendar underlines the focused date so the shown date's
  ink square still shows where focus is.
  Where a row's Save is revealed on hover, it always shows on a screen that
  cannot hover and is at least 760px wide; below that, see Platform.
- **Surfaces.** No hairlines, borders, radii or shadows; the one drawn line is
  the ink foot of a focused field. Separation is space
  and tone: `--x-tone` under a hovered or focused row, and an unfolded fold.
  The action cell is the one exception, below.
- **Colour.** OKLCH, greyscale paper and ink, warm hue 95. Colour appears only
  in data, in the action cell's pink, and in an article's links, which take
  `--x-link` blue (ADR 0039): a Feed's name and Cadence take its Rhythm's colour — Firehose
  `oklch(0.63 0.19 35)`, Daily `oklch(0.78 0.14 82)`, Weekly
  `oklch(0.62 0.12 150)`, Monthly `oklch(0.52 0.08 250)`, Inactive grey — with
  lightness capped at 0.49 on light paper and held at 0.745 or more on dark, so
  a name reads at 4.5:1 on paper, tone and wash alike. Grey text meets the same
  4.5:1 on every ground it sits on. Saved is the
  pink: a saved row sits on a pink wash and shows the word Saved beside its
  time, and selected text takes the same pink. The wash lies over the hover
  tone, deepening to `--x-wash-deep` under a hovered or focused row. Choosing
  Save sweeps it in from the left over 240ms and Unsave draws it back to the
  left over 180ms, both on `--ease-drawer` (a `transform: scaleX()` transition, so a
  second click reverses it from where it stands); it follows the Save word's
  pressed state, so it moves before the Library answers and draws back if the
  save fails. Under reduced motion it fades instead. Dark follows Appearance through `light-dark()`,
  and a chosen Theme is in place before the first paint of a reload (ADR 0036).
- **Moving between screens.** A screen changes the moment it is asked for and
  never waits for its content. What it loads fades in where it lands over
  240ms: the Digest as a whole (its options, days and legend together, never a
  row that later leaves), the Library and a Feed's Feed Items the first time
  they arrive, and the Reader View as below (ADR 0035). A note that something
  is loading shows only from 400ms on. The page is paper from the first frame. A screen come back to
  is scrolled to where it was left in the same frame its content lands.

## Sign-in and setup

Before the access gate opens there is no top bar and no ledger, only one
column of `28u` held at the optical centre of the page. It opens with the name
simple in weight 500 and, directly under it in grey, the heading that says what
to do: Enter the password for this installation; Claim this installation with
the setup secret it was deployed with; or Can't reach simple and why, with
Retry. Each field is one toned bar holding its grey label, the input and a grey
Show that keeps the width of Hide, and the labels of stacked bars share one
column. The submit word is the only Sign in or Claim installation on the
screen. A refused field says why under its bar, takes focus and shakes once
(not under reduced motion); anything else is said under the submit word. While
simple is opening the column says so, from 400ms on, so a quick opening shows
only paper.

## Top bar

One row at the top of every screen: the places (Digest, Library, Feeds) in the
label columns, the current one in weight 500; the search line in the main
columns; and Settings at the end. The search line's prompt names its Search
Scope and it submits to Search results; `/` focuses it, except while another
field has focus. Below 760px the
places and Settings share the first line and the search line follows.

## Action cell

Every screen but Settings keeps its options and actions in one action cell
(ADR 0037), never in rows of its ledger. At rest it is a four-point candy star,
first point up, in the bottom-right corner, 52px in from each edge and 30px
more from the bottom, so it clears the sticky legend (44px from each edge
below 760px). It is the same star on every screen, and the logo:
`favicon.png` (32px) and `apple-touch-icon.png` (180px, on light paper) in
`src/client/public/` are this star rendered by `candy.ts` with the opened body.
Hovering stretches its rays and pressing squashes it, and it springs back.

Pressing it, or `.` from anywhere but a field, opens it: the rays fold into a
round core and the screen's arms grow out of it, up and to the left, fused to
it by necks of the same material, each a little after the last, while the page
dims to 55% and the arms settle onto frosted glass. Below 760px the arms stack
above the corner instead. The arms are Actions (actions as ink words, the
links, the Add a Feed form), Time (the Digest's Day) and View (each choice
as a row: its grey label, then its words, the chosen one pressed into a well;
below 760px the label sits above its words, which wrap whole). A count, where the screen has one, heads the first arm. The arms are a
labelled dialog: focus moves to the first control in them (after a touch, to
the arms themselves), Tab stays inside, and Escape, `.`, the core or a press
anywhere else closes it, running the motion backwards, and returns focus to the
star. An action that leads into the page, a Feed's Edit or Unsubscribe, closes
the cell and leaves focus where the page puts it. Every word and link underlines
under keyboard focus and on hover, and stays ink. A word sinks into a well
while it is pressed, and an action that stays pressed, Saved, keeps its well.
The Add a Feed field is a well too, and under focus it takes the ink foot
every field takes. While an arm grows or shrinks, its words and frost show only inside its gel,
so they emerge from under the rim as the gel reaches them. Under reduced motion
the cell opens and closes at once.

The material is pink candy: a see-through body, deeper at the rim, lit white
from the top left and pink from the bottom right, over a soft pink glow. Its
words are dark pink, its grey a lighter dark pink, both at 4.5:1 on the body
and in a well in light and dark. A well is lit as the body is: shaded under
its top-left lip, catching light along its bottom-right one, reaching three
quarters of a unit past its word; under forced colours it draws a line
instead. Without WebGL2 the star and the arms are plain pink. Nothing
moves or paints while the cell rests.

## Digest

The Digest's action cell holds the Day, the day shown with a 5-week calendar
to pick another (picking one closes the cell), and two choices: Layout, Index,
Columns or Wall (kept per device), and Firehose, Fold or Lane. Its ledger
holds one line, only when there is nothing to show: no Feeds yet, with Add a
Feed; nothing yet while the Feeds have still to publish, with See your Feeds;
nothing on or before the day; or the Digest failing to load, with Retry.

In the Index layout, days follow as rows: title, Feed, time, with Save
revealed on hover or keyboard focus (it fades, so it stays in the tab order).
A sticky legend at the bottom names the
columns; the page keeps its height clear when scrolling a focused control into
view, so Tab never leaves one under it. Show older days pages by whole days
(ADR 0011).

The two other layouts set each day's Feed Items as cards: the Feed Item's
image when it has one (proxied, ADR 0018; capped in height and cropped), the
title, the Feed and time with Save (a long Feed name is cut, never the time),
and up to four lines of summary. A saved
card sits on the pink wash. A Firehose fold is a card too: the count, the Feed
and span of times, and the latest title with its time; unfolded, the same
list goes on to every title, scrolled inside the card past the height an image
is capped at, so a busy Feed never stretches the day.

- **Columns.** Cards are dealt in turn into up to four stacks, at least 200px
  wide, so the newest run across the top. A card that grows pushes only the
  cards below it in its own stack.
- **Wall.** Cards hang from a shared bottom line on twelve columns, placed in
  a cycle of four row patterns that starts at the day of the month, so
  neighbouring days start on different patterns. Images are capped at 72% of the window height.
  A fold card hangs from the top of its row instead, so it unfolds downward
  from where it stands.

Below 760px both become one column. Under Lane, the cards narrow to make room
for the Lane as the rows do. The legend shows only for Index.

The Digest moves in three places (ADR 0026, `motion.ts`):
another day keeps the one on show until it answers, then fades in over 240ms,
rising 12px when going back in time and falling 12px when coming forward; the
days Show older days adds fade in 60ms apart; and a fold, as a row or a card,
opens over 240ms and closes over 180ms by its height on `--ease-drawer`, the
titles it reveals fading in. Its head keeps one line and one place in both
states, so only the rows below it move. Under reduced motion the height changes at once and only the fades
remain.

A Firehose Feed is treated one of two ways, chosen in the action cell's Firehose
row and kept per device:

- **Fold** (default). Each Firehose Feed's Feed Items for the day become one
  row where its latest stands: the count, the latest title in grey, the Feed,
  and the span of times. A Firehose Feed with one Feed Item that day stays a
  plain row; the latest title is cut to one line. The whole title cell
  unfolds it. Unfolded, the fold is one toned drawer grown down from its head,
  flush with the row above: the head keeps the count and says Fold where the
  latest title stood, and its rows give title and time, never the Feed again. Which folds
  stand open is kept on the history entry (ADR 0028).
- **Lane.** The day's Firehose Feed Items move to the last three columns, as
  tall as the day's own rows and scrolled inside it, its scrollbar showing
  where the platform draws one; the rows narrow to make
  room. On a phone the Lane follows the day's rows.

## Feed

A ledger in three groups separated by one and a half units:

- **Identity and pulse.** The Feed's name in weight 500 and its Rhythm colour
  beside its home page link; the description below it when present; and one
  summary line carrying the Rhythm, 30-day item count, Feed Availability with
  when it was last checked, and the date subscribed. Edit turns the name and
  description lines themselves into fields on the page tone, with Save changes
  and Cancel after the description, keeping the rest of the screen steady; an
  empty line falls back to what the Feed reports, shown as the placeholder.
  Save changes stays grey until something changed; Escape or Cancel leaves the
  form.
- **Cadence.** 26 weeks of Cadence as hard 9px squares, each day with items a
  button that brings that day into view. The squares stay under 24px because
  the Feed Items below reach every day too (ADR 0034).
- **Unsubscribing.** Unsubscribe in the action cell closes it and opens a
  toned confirmation block below the Cadence saying what it does, with a
  confirming press (which takes focus, and unsubscribes and returns to Feeds)
  and Cancel.

The action cell holds Refresh now, Edit and Unsubscribe, then the Polling
interval and the Reading Source as choices. Its Feed Items follow by day
without a Feed column.

## Feeds

The action cell counts the Subscriptions and holds Add a Feed and Import; the
ledger says only that the Feeds are loading or that there are none. Add a Feed is
an address line: a pasted address is read at once, a typed one after a pause;
a site naming several Feeds lists them to choose from; the chosen Feed shows
its Rhythm, its last Feed Item and its newest titles above Subscribe, which
opens the new Feed. Import an OPML file reports what it added. With no Feeds
yet, the action cell opens on arrival with the address line focused; the empty
Digest's Add a Feed leads here.
The Feeds follow grouped by Rhythm, each row the name, the site and its Feed
Items over the last 30 days. A Feed not yet checked says Waiting for first
check, and the list asks again every two seconds, up to thirty times, until
none waits; an import starts the count again. A Feed that stopped answering
says why and since when, with Retry, which checks it at once and says whether
it answered.

## Library

The action cell counts the saved Feed Items and holds Order: Newest saved,
Oldest saved or By Feed (kept on the history entry). The ledger says only that
the Library is loading, failed or empty. Rows group by the month saved, or by
Feed when ordered By Feed. A row gives the title, the
Feed in its Rhythm colour (grey with a tooltip once unsubscribed) and the day
saved. Nothing carries the pink wash, since everything here is saved: Saved
shows on hover or focus, and pressing it greys the row and leaves Save showing
so the change can be undone.

## Reader View

The wall label on the left, in groups a unit apart: the way back; the Feed,
the day and time, and reading time; and the Reading Source shown for now, when
it is not the one chosen. The
action cell holds Save, the Discussion, Open the Original webpage and Copy link
(Copied for two seconds), then the Reading Source and Text size as choices.
The day and time come with the Feed Item, and the reading time keeps its
line while the body loads, so nothing in the label moves when the body
arrives. The title, the summary as an excerpt in grey
(three lines, or whole when no body could be read) and the body in the main
columns, at most 66ch. Opening the Reader View shows the way back at once;
the title, excerpt and body fade in over 240ms, rising 6px, and the rest of
the label, the outline and Next fade with them (only the fade under reduced
motion). Opened from a row in the Digest, the Library, a Feed or Search, the
title, excerpt, Feed, day and time fade in at once from that row, and when the Feed Item arrives only
the body, reading time, outline and Next fade in; nothing already on screen
moves or fades again. A body that arrives later, from the
Original webpage, fades in the same way with its reading time and outline.
On a phone the label drops the way back: the system's back gesture leaves the
screen.
Stepping with Next, `j` or `k` keeps the Feed Item on show until the next one
answers, then swaps it in without a fade, already at the top, and Next keeps
its place throughout, so `j` and `k` never replay a fade. A waiting note shows
only after 400ms. With three or more headings, an outline on the right follows
the reading position, the current heading in ink at weight 500; when the
outline is taller than the screen it scrolls with a visible scrollbar. Next is
pinned to the bottom edge in the Digest's columns from the frame it appears,
however short the body or before it arrives, and under keyboard focus it takes the tone and underlines its title.
Next and `j` follow the Digest's folding: from a quiet Feed they skip
the Firehose, from a Firehose Feed they stay inside it; `k` steps back and
Escape returns.
The body sets the publisher's Markdown so its structure survives a skim
(ADR 0039). A link is `--x-link` blue with an underline in the same blue at
38%, full on hover. Bold is weight 700; italic is Geist's own italic at 500.
H2 is 1.25em and H3 1.0625em, both at 600, with H4 at body size and H5 and H6
in grey; each sits a third of a line above the text it titles. Blocks stand
three quarters of a line apart. A quote keeps the ink on the tone, with a
quarter-unit strip of the deeper tone along its start; a rule is three grey
dots; a table puts its header on the tone and every other row on a lighter
one. A footnote reference is a small grey number that scrolls to its note, and
the notes close the body, smaller and grey, each scrolling back. From 761px to 1024px the label takes three columns and the
body moves over by one. Below 760px the label sits above the title, each group
a wrapping row, and the outline is hidden.

## Search results

The ledger quotes the search and counts what matched. The action cell holds
Search in, when the search has a Search Scope to leave (the scope's name or
Everywhere), and Order, Best match or Newest (not for a search of Feeds); a
search of Feeds with no Search Scope to leave has no cell. A Feed gone from the
Subscriptions says so and offers Search everywhere.

Feeds whose names match come first, as the Feeds screen's rows. Matching Feed
Items follow grouped by Feed, the groups in the order their best result
ranks: the label column names the Feed in its Rhythm colour, counts its
matches and, in a search of everything, offers Search only here, which
narrows the search to that Feed.
Each row gives the title and up to two lines of snippet, with matched words on
the deeper tone, and the day and time, with Save revealed on hover or focus.
A three-way choice of layouts (a ledger in the Digest's columns, this one, and
a concordance aligned on the matched word) was prototyped and this one kept.

## Settings

One ledger: Theme (System, Light or Dark, kept on this device), Timezone (the
platform's own select, on the page tone), Export (Subscriptions as OPML, or Everything as JSON),
Account (Change password and Sign out) and the version. Change password opens
below the Account row a note that it signs out every device, then the lines
sign-in and setup use: Current password, New password and Confirm new
password, each labelled with Show beside it. Its Change password stays
pressable and refuses an empty or mismatched line on that line.

## Not built from the prototype

- **The Images choice.** Columns and Wall always show a Feed Item's image
  when it has one.
- **Live filtering from the search line.** The line submits to Search
  results, which search the whole installation by Search Scope.
- **Check all Feeds now.** The prototype's Feeds menu offers it; no screen has
  it, and the API checks one Feed at a time.

## Platform

On a phone (below 760px with a coarse pointer) the search line, every field
and every select set 16px, so iOS does not zoom into a focused field (ADR
0029). Below 760px the Feed's Cadence squares sit 2px apart instead of 3px, so
26 weeks fit a 320px screen.

Below 760px the lists keep to the title and the Feed. Saving happens only in the
Reader View: no row, card or Lane item in the Digest, Library, a Feed or Search
results offers Save, but a saved one keeps its pink wash and the word Saved, so
the state never rests on colour alone (the Library, where every row is saved
and none is washed, shows neither). The Digest, the Library and a Feed's Feed
Items drop their times as well, leaving the day or month
label to place them; Search results keep the day, the only date they carry.
Each row is a half unit above and below, so rows stand a whole unit apart, and
the whole row opens its Feed Item (a Firehose fold's head unfolds it) while the
Feed's name stays its own link; the row takes the tone the moment it is
pressed. The day or month label sticks to the top on the page tone while its
rows scroll under it, and the page keeps that much clear at its top when focus
moves, so a focused row never sits hidden under the label. Each place and
ledger action is padded by half a unit so its tap target meets its
neighbour's, and words that wrap sit a unit apart so their targets meet line to
line too. In the action cell every word is a quarter unit above and below, so
each is at least 24px tall and stacked words meet, and the star itself is a
64px target.
