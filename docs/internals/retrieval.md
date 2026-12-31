# Retrieval

Every outbound request goes through [Retrieval](../../src/server/upstream/retrieval.ts). Publishers choose the addresses the server contacts, so a caller picks a named operation and cannot raise its limits. It can only give up sooner. A shared helper around `fetch` was rejected because each caller could skip a check.

## Destinations

- Every redirect hop is [checked](../../src/server/upstream/destination.ts) again, and the connection is pinned to the checked addresses. Otherwise a name could resolve differently between the check and the connection.
- One disallowed address refuses the whole name. A DNS rebinding attack looks like a mixed answer.
- A Feed must not reach the installation's own API. The check compares names and ports. Another hostname, the public IP address or a directly published container port still gets through.
- A proxy usually serves one site on ports 80 and 443, so both count as the installation. The cost is that a separate site on the other port of the same host cannot be a Feed.

## OpenRouter's key

Only the OpenRouter operations accept a key. They restrict the origin and refuse redirects. When a request carries a key, log the error code and not the exception message, which can include the key or the body.

## Deadlines

- The wait for an answer and the wait for the body have separate deadlines. With one, a Feed that sends a large body slowly looks like one that never answered.
- A model can take over a minute before answering, and OpenRouter sends headers first while streaming keepalive spaces during long reasoning passes (a DeepSeek Flash sort at `max` effort exceeded 120 seconds in December 2026), so both deadlines are long. Checking a key is a separate operation so the User does not wait behind background requests.

## Capacity

Do not run more Stories workers than the model limit. Two more requests would wait with their deadline already running. Any beyond that would be refused as busy, and a sort could then run without those Gists.

Eight concurrent model requests were chosen in December 2026. One pass over 241 entries, sorting included, took:

| Concurrent requests | Seconds |
| --- | --- |
| 2 | 1,009 |
| 8 | 293–299 |
| 16 | 199–229 |

Sixteen saved about 80 seconds on a backlog that is typical only at setup or after a pause. Those runs came before flex requests had a 30-second deadline. With it, eight took 160 and 184 seconds on 22 December. Sixteen was not timed again.

Pages for Gists are fetched one at a time, because 133 of them took 50 seconds in all.
