# Trust only the nearest proxy

The documented deployment terminates HTTPS at a proxy. Ignoring its forwarded scheme breaks same-origin checks. Ignoring client addresses lets one visitor exhaust the sign-in budget for everyone.

Trust only the rightmost entry appended by that proxy. Earlier entries can come from the caller. On a directly exposed service even the last entry is untrusted. Disable `TRUST_PROXY_HEADERS` [in that configuration](../DEPLOYMENT.md#configuration) or callers can evade the per-address limit. The installation-wide limit still applies (ADR 0003).

Send `Strict-Transport-Security` on every response. Behind the proxy the service cannot tell HTTPS from HTTP without trusting a header, and browsers ignore this one over plain HTTP.
