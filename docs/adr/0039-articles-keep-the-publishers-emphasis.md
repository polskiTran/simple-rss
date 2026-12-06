# Articles keep the publisher's emphasis, and their links are blue

The Reader View set an article's Markdown almost flat. Headings were body text at weight 500, the weight that also marks the title and the current outline entry. Bold was 600 against a 400 body, and italic was slanted by the browser because only Geist's upright face was loaded. A quote was grey, so it read as less important than the article. A rule was a blank line. Links had no underline at all: the base `a { text-decoration: none }` in `styles.css` won, and `.article-link` set only the underline's colour. A reader could not tell, without hovering, which words went somewhere else.

A prototype (`docs/design/prototypes/article-markdown.html`) set the body against the shipped rules, with links in ink, blue or pink and emphasis by weight, a pink tint or a pink marker. The User chose blue links and emphasis by weight.

## What changes

- **Links** are `--x-link`, `oklch(0.47 0.13 255)` on light paper and `oklch(0.79 0.1 255)` on dark, underlined in the same blue at 38% and in full on hover. The blue sits near Monthly's hue, but a link's underline separates it from a Feed's name, which is never underlined at rest.
- **Emphasis** is weight, not colour. Bold is 700, italic is Geist's own italic at 500, and bold italic is 700.
- **Headings** step in size: H2 1.25em, H3 1.0625em, H4 body size, all at 600; H5 and H6 at 500 in grey.
- **Quotes, rules, tables and footnotes** get visible forms built from the tone, as `docs/DESIGN.md` Reader View describes.

## What this amends

- **ADR 0033 and `docs/DESIGN.md` Colour.** Colour appears in data, in the action cell's pink, and now in article links. Article links are the one place where a hue tells the reader what they can do, and an ink underline alone was too easy to miss in long text. `tests/client/design-foundation.test.ts` holds `--x-link` at 4.5:1 on paper and on tone.
- **`docs/DESIGN.md` Type.** Weight 500 still marks the current place in the interface. Inside an article the publisher's markup sets weight, so headings take 600 and bold 700.

## Why the others lost

- **Ink links** kept the greyscale, but in a long article a 32% underline was the only signal and it was easy to miss.
- **Pink links** used the pink that already means Saved and selection.
- **Tinted emphasis** would have put two hues in one paragraph next to blue links.
- **A marker** looked heavy in articles that bold a lot, and covered the link underline where bold sat inside a link.

## What this accepts

An H2 at 1.25em and 600 now outranks the Reader View's title, which stays 1em at 500. The title is marked by its position, above the excerpt and the body. If that reads wrong, the title should step up rather than the headings stepping back down.
