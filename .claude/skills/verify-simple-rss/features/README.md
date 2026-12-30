# UI verification recipes

Use the [verification harness](../SKILL.md) for `verify` commands. Only sweeps need `verify up`. Journeys build their own client. Specs use the last build in `dist/client`, so rebuild after editing.

```sh
pnpm build:client
spec() { pnpm exec playwright test --workers=1 "$@"; }
unit() { pnpm exec vitest run --project client "$@"; }
```

- [Digest](digest.md) · [Stories](stories.md) · [Reader View](reader.md) · [Saving](saving.md)
- [Feeds list](feeds-list.md) · [Feed](feed.md) · [Search results](search-results.md)
- [Top bar](top-bar.md) · [Action cell](action-cell.md) · [Settings](settings.md) · [Signing in](signing-in.md)
