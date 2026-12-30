# Authenticate one User inside the installation

A Setup Secret and a password keep the image portable without requiring Cloudflare Access or another identity provider. A Session belongs to the current password verifier. Sign-in must check the verifier again when issuing a Session, or a concurrent password reset could leave an old credential valid.

We chose Argon2id with 19 MiB, two passes and one lane, the second of OWASP's recommended configurations. Bound input in bytes before hashing because one character can occupy several bytes. See the [password tests](../../tests/server/auth/password.test.ts).

A short Setup Secret leaves setup unavailable. Anyone who reaches an unclaimed installation can guess at it, so a short one protects nothing.

Every route that checks a secret uses `src/server/auth/rate-limit.ts` `LoginRateLimiter`, including setup. Count attempts before checking secrets so parallel guesses cannot all pass at once. Delays per address alone cannot bound simultaneous attempts across addresses. An installation-wide limit can temporarily block legitimate sign-ins, but existing Sessions keep working. It refuses before recording the attempt, which also bounds memory when a caller rotates addresses. The limiter stays in memory. Losing it gives an attacker nothing they could not get by waiting out the window, and only the User can restart the process.
