# Apply the Theme before first paint with one hashed inline script

Waiting for the app flashed the system Theme when the User had chosen another. A separate blocking script at a stable URL would add a cache revalidation before first paint. The small inline script in `src/client/index.html` therefore repeats the stored Appearance lookup.

The content security policy in `src/server/http/security-headers.ts` allows that exact script by SHA-256 hash without enabling arbitrary inline scripts. Even a whitespace edit changes the hash. `tests/server/http/static-assets.test.ts` checks it against the source, and `tests/browser/settings.spec.ts` checks the built page before the app loads.
