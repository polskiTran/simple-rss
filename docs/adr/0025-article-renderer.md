# Render articles with Streamdown, trimmed and styled by the client

The Reader View renders Feed Content and the Original webpage as Markdown with Streamdown (`components/article-markdown.tsx` `ArticleMarkdown`), imported lazily (`screens/reader-screen.tsx` `loadArticleMarkdown`) so the rest of the client never loads it. Streamdown parses and the client draws. Prose blocks are overridden with plain elements styled by `.article-body` in `screens/screens.css`; code blocks stay Streamdown's for their Shiki highlighting, which `components/article-code.ts` runs once for both themes.

Three parts of the build look wrong and are deliberate. Each has to be checked against every Streamdown upgrade by building and reading the chunk names.

- `vite.config.ts` aliases `rehype-raw` to `src/client/no-raw-html.ts`, a plugin that does nothing. Streamdown imports `rehype-raw`, and parse5 with it (about 170 kB), even though the client drops raw HTML from its rehype plugins.
- The lazy renderer's chunk is renamed `article-renderer` in `chunkFileNames` rather than grouped with `manualChunks`. The entry preloads a manual chunk group, which would defeat the lazy import. The default name, `mermaid-*`, comes from a Mermaid stub this build does not ship.
- Fonts are never inlined as `data:` URLs (`assetsInlineLimit`). The content security policy loads fonts from `'self'` only (`http/security-headers.ts`), and the smallest subsets of the variable faces fall under Vite's 4 KB inline limit.

`styles.css` keeps what Streamdown's classes need. `@source` points Tailwind at Streamdown's built files. `@custom-variant dark` follows `data-appearance` before the system setting, so Streamdown's `dark:` classes follow the User's Appearance. The code-block rules sit outside every `@layer`, because an unlayered rule outranks the layered utilities Streamdown puts on the same elements.
