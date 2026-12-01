# Apply the Theme before the app with one hashed inline script

Appearance lives in `localStorage` and `appearance.ts` applies it by setting `data-appearance` on `<html>`. That ran in the app bundle, after the first paint, so a Theme that differed from the system's flashed the system's paper on every reload until the app arrived.

`src/client/index.html` carries one inline script in `<head>` that reads the same `appearance` key and sets `data-appearance` before anything paints. The app still applies Appearance at start (`main.tsx`), which repeats the same value.

The content policy stays `script-src 'self'` with that script's SHA-256 hash added (`src/server/http/security-headers.ts`), never `'unsafe-inline'`: the browser runs this exact script and refuses any other inline one. Vite copies the script into the built shell byte for byte. `tests/server/http/static-assets.test.ts` hashes every inline script in the shell and fails when the policy does not carry its hash, so editing the script without updating the hash fails `pnpm test` rather than silently losing the Theme in production.

A script served from `/` was considered and rejected. It needs no hash, but the shell's files are served `no-cache`, so it would cost a revalidation round trip before every first paint, the delay this change exists to remove.
