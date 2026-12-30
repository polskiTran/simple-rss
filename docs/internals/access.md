# Access

## Claiming and signing in

- The password verifier is the claim on the installation. A separate flag could disagree with it. Resetting the password can therefore claim an unclaimed installation.
- A Setup Secret and a password keep the image portable. Cloudflare Access or another identity provider was rejected.
- Passwords use Argon2id with 19 MiB, two passes and one lane, from OWASP's recommended configurations.
- Every route that checks a secret uses the [same limiter](../../src/server/auth/rate-limit.ts). Count an attempt before checking it, or parallel guesses all pass at once.
- The installation-wide limit can block the User's own sign-in for a while. Existing Sessions keep working.

## Routes

- A new route under `/api/` is private unless its exact path is [exempted](../../src/server/http/require-session.ts), so forgetting authentication there is safe. The cost is that a smoke test cannot read the version. A route outside `/api/` gets neither the Session check nor the same-origin check.
- The [same-origin check](../../src/server/http/same-origin.ts) covers public paths too. Another site could otherwise send claim, sign-in and sign-out requests from the User's browser.

## Images and fonts

- The browser loads nothing from outside the installation. A publisher's image would tell them when and from where the User read it.
- The [image proxy](../../src/server/images/) serves only addresses the server stored or signed. A signature must outlive every cached response that contains it. The signing key lasts as long as the process, so an article cached across a restart can lose its images.
- Every proxy failure gets the same answer, except for limits, where trying later can help. The logs hold the reason for a failed retrieval.
