# Load the Markdown renderer on intent to read

The server excludes raw HTML from both Reading Sources (ADR 0024), so `streamdown/core` avoids shipping an HTML parser of about 170 kB (August 2026, before that entry existed). Loading the renderer on focus or pointer interaction with a Reader View link lets the download start before the click while keeping it out of the initial bundle. Once loaded, `src/client/screens/reader-screen.tsx` renders it directly because React reveals suspended content on a 300 ms throttle even when the module has loaded.

In `vite.config.ts`, the renderer's chunk is renamed because its default name comes from a Mermaid stub this build does not ship. Grouping it with `manualChunks` instead caused the entry page to preload it. After a Streamdown upgrade, build and read the chunk names. `tests/browser/reader.spec.ts` checks when the browser requests it.

One Shiki pass supplies both themes so changing Appearance needs no new highlighting. The code block styles in `src/client/styles.css` sit outside CSS layers so they override Streamdown's Tailwind utilities. The `dark` variant there follows the chosen Theme before the system's, so Streamdown's own dark classes do too.
