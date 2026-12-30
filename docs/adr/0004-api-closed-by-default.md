# Close the API by default

A new route must be private even if its author forgets authentication. The [Session guard](../../src/server/http/require-session.ts) exempts exact paths so a route cannot inherit an exemption from its neighbours. The cost is that an unauthenticated caller, including a smoke test, cannot read the version.

The browser supplies an Origin for state changes. The [same-origin check](../../src/server/http/same-origin.ts) rejects missing and mismatched origins even on public paths, where another site could otherwise initiate sign-in or claim the installation.

An identifier that does not parse gets the same 404 as a well-formed one the installation does not hold. Neither names anything here, so a separate 400 would add a distinction without a use.
