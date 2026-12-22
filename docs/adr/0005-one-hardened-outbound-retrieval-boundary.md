# Retrieve the outside world through one hardened boundary

Every outbound request goes through one deep module in `src/server/upstream` rather than calling `fetch` or a raw HTTP adapter. Callers state the operation, and the module owns that operation's method, content types, decoded-byte ceiling, deadlines, redirect policy, permitted destination, and concurrency budget (`upstream/retrieval.ts` `RETRIEVAL_PROFILES`). There are seven operations:

| Operation | For | Destination | Redirects |
| --- | --- | --- | --- |
| `feed` | Polling a Feed | Any public host | Five at most |
| `discovery` | The Add feed preview, which accepts web pages as well as Feeds (ADR 0012) | Any public host | Five at most |
| `reader` | The Original webpage, while a reader waits | Any public host | Five at most |
| `image` | The image proxy | Any public host | Five at most |
| `gist` | The Original webpage, fetched in the background for a Gist | Any public host | Five at most |
| `model` | A request to a model at OpenRouter, for a Gist or for sorting | `https://openrouter.ai` | Refused |
| `model-check` | Checking a key and a model at OpenRouter, while the User waits | `https://openrouter.ai` | Refused |

Callers may supply a trace id or cancellation, and the validators for a conditional request to a publisher, but cannot broaden a profile or skip a safety check. The module exposes no arbitrary-URL HTTP route.

The rejected alternative, per-caller `fetch` plus shared helpers, makes every safety rule optional. A generic caller-configured retrieval interface would move policy knowledge back into each future feature. The cost of this one is maintaining a small Node `http`/`https` adapter and the registry classification.

## Requests that carry a key

`model` sends a POST with a JSON body and a bearer key, and `model-check` sends a GET with a bearer key. `upstream/retrieval.ts` `RetrievalRequest` is a union, so no other operation can be given a key, only `model` can be given a body, and neither can be given conditional validators. The two are separate operations because a model may take over a minute to answer, and a person checking a key must not queue behind background requests.

The key can only go to OpenRouter. The origin is part of the profile, so plain HTTP, another port, a subdomain, or a lookalike host is refused before its name is resolved, and the destination checks below still apply. These profiles allow no redirects: the first one fails as `too_many_redirects` and is never requested.

The key and the body never reach a log record or a failure's `reason`. An error thrown while sending them is reported by its error code and never by its message, which this module does not control. A key that a header cannot carry is refused before the header is built, because the platform's own error would quote it.

## Destinations

Every profile permits HTTP and HTTPS at most, and rejects URL credentials, localhost, addresses that are not globally reachable, and the installation's required canonical `PUBLIC_ORIGIN`. Every redirect is revalidated independently.

The check resolves every address a name answers with, and one address that is not globally reachable refuses the whole name, since a mixed answer is how a rebinding attempt looks. Names that are, or end in, `localhost`, `local`, `internal`, or `arpa` are refused by name before any resolution, because inside a deployment such names can resolve differently than on the host and an address check could pass them. Hostnames are compared without a trailing dot, which `URL` keeps, so `example.com.` cannot slip past a rule for `example.com`. `PUBLIC_ORIGIN` is matched by host and effective port, not scheme, because the platform proxy may answer HTTPS outside while the service answers HTTP inside. A Feed or Feed Item link can therefore never steer a retrieval into the installation's own API, which is why `PUBLIC_ORIGIN` is required.

`private` and `reserved` mean every address that is not globally reachable under the IANA IPv4 and IPv6 special-purpose registries, including embedded IPv4 forms. `upstream/addresses.ts` classifies an address from one table per family, each row a CIDR prefix with its registry name and either the class it gives or, for the IPv4-mapped, NAT64 and 6to4 prefixes, the byte offset of the IPv4 address it carries, which the IPv4 table then judges. The narrowest prefix that contains the address decides, as in a routing table, so a globally reachable exception such as 192.0.0.9/32 sits beside its /24 and row order means nothing. An address no row contains is `public` in IPv4 and `reserved` in IPv6, where only 2000::/3 is listed as global unicast. IPv6 therefore fails closed, and the rows for ::/96, 64:ff9b:1::/48 and 100::/64 restate that default so the table still reads against the registry. The documentation block 3fff::/20 is held as the whole unassigned 3ff0::/12 that contains it. A row whose address sets bits past its prefix length fails at startup rather than matching a range nobody wrote. `tests/server/upstream/addresses.test.ts` pins the first and last address of every row and one address beside it.

One development exception exists. `ALLOW_RESERVED_FETCH_DESTINATIONS=true` outside production allows the IPv4 benchmarking range 198.18.0.0/15, because some sandboxes answer every lookup with 198.18.0.1. `NODE_ENV=production` ignores the variable and the process warns once at startup. No other non-global range is exempt.

## The network adapter

The raw network adapter is an internal seam of the retrieval module, not a dependency available to any other module. Each hop's name is resolved once, by the destination check. The adapter's socket is pinned to the addresses that check approved and never resolves again, so there is no DNS-rebinding window, while TLS still names and verifies the URL's host. Node does not call `lookup` for a host that is an address literal, so the adapter checks a literal against the approved addresses itself (`upstream/network-client.ts`). The pinned lookup honours the `family` and `all` options Node passes, so a dual-stack connection attempt chooses only among the approved addresses.

The adapter never follows redirects, fully decodes every declared supported content encoding, and rejects unknown or malformed encoding chains. It sends a request body whole, with its length in bytes. It closes the underlying connection when work is cancelled or exceeds its limit, including while a body is still being sent, and a cancelled request rejects at once, whatever state it is in, rather than waiting for the destroyed request to report an error.

The keep-alive agents set no `maxSockets`: a Node agent queues requests over its cap, a queued request cannot be destroyed until a socket frees, and a cancelled retrieval would then wait on some unrelated retrieval letting go of its socket. The Retrieval gates bound concurrency instead, and the agents only pool idle sockets, each still connected to an address an earlier check of the same host approved.

## Deadlines

Each profile carries two deadlines. `timeoutMs` starts before the retrieval queues for capacity and covers queueing, resolution, connection, sending any body, and every redirect hop up to the final response's headers. `bodyTimeoutMs` starts at those headers and covers the body to its last decoded byte. One timer for both would make a Feed that is slow to send a large body report itself as a Feed that never answered.

Every operation but `model` has ten seconds to answer. The body then has sixty seconds for `feed` and `discovery`, thirty for `reader`, `gist` and `image`, and ten for `model-check`. `model` has 120 seconds for each, because a model can take over a minute to answer and OpenRouter can send its headers before the model has finished. A caller may give up sooner by cancelling, as a Gist's flex request does (ADR 0041).

The deadlines fail as `timeout` and `body_timeout`, which the User is told apart and which Feed Availability stores as one `timeout` category. The body deadline is armed on the body stream itself, so it fires whether or not anyone is reading: a caller that never reads or cancels a body cannot hold its capacity slot past the deadline. A deadline that passes mid-body errors the stream rather than closing it, so a truncated body never passes for a whole one.

## Capacity

Resource limits apply to the process as a whole, not merely to one publisher: DNS work, queued and active retrievals, decoded bytes, and open or idle sockets are bounded globally, with smaller operation budgets preventing one kind of work from starving another. Fifteen retrievals run at once across all operations. Background work holds at most nine of those slots, eight for `model` requests that can each take minutes and one for a `gist` page, which leaves six for Feeds, the Reader, and images. The shared limit is computed from the two background limits, and the Stories loop runs as many workers as the `model` limit allows. A worker over that limit would be refused as `busy`, which records nothing, and a sort could then run without most Gists.

Eight comes from timing a first pass over the same 241 entries, Gists and sort together, before flex requests had a deadline of their own. It took 1,009 seconds with two `model` requests at once, 293 and 299 with eight, and 199 and 229 with sixteen. Sixteen was rejected: it doubles the open requests to save about 80 seconds on a pass that is only this long the first time or after a pause. One `gist` page at a time is enough, because 133 pages took 50 seconds in all.

## Answers

`retrieve` returns the body as a stream and holds the operation's capacity slot until that stream ends. The caller must read it to the end or cancel it, and the slot is released only then. `retrieveBytes` reads it for the caller and returns bytes that own their whole `ArrayBuffer`, allocated fresh at offset zero with nothing else in it, so a caller may transfer `bytes.buffer` to a worker.

Failures come from a fixed set of safe categories. A failure's `reason` names the rule that refused, never URL credentials or a query string, so it is safe to log. It is never shown to the User, whose text comes from the failure code (`http/retrieval-answers.ts`).

Tests of callers inject `Retrieval`, while tests inside `tests/server/upstream` may replace the adapter and resolver to model slow, moving, oversized, lying, redirecting, and compressed publishers.
