# Give Retrieval sole control of outbound HTTP

Publishers choose the addresses the server contacts. A shared helper around `fetch` would leave each caller free to skip a check or widen a limit. A generic interface configured by its callers would move the same policy into every feature. Callers choose an operation from `src/server/upstream/retrieval.ts` `RETRIEVAL_PROFILES` and may cancel it. The cost is maintaining a small HTTP adapter and a table of address ranges.

## Destinations and credentials

`src/server/upstream/destination.ts` `validateDestination` checks every hop. Local names can resolve differently inside a deployment, so they are refused before resolution. A mixed DNS answer is how a rebinding attempt looks, so a single disallowed address disqualifies the name. Pinning the connection to the checked addresses closes the gap between resolution and connection. Node skips its `lookup` hook when the host is already an address, so `src/server/upstream/network-client.ts` checks those itself. A Feed or a link must not steer a retrieval into the installation's own API. A proxy usually answers for one site on both ports 80 and 443, so refusing only the configured port would leave the other open. The cost is that a separate site on the other port of the same host cannot be a Feed. The check compares names and ports, so another hostname, the public IP address or a directly published container port still gets through.

An address the table does not list is public in IPv4 and refused in IPv6, where the registry assigns only one block for global use.

Outside production, one setting permits 198.18.0.0/15 because some sandboxes answer every DNS lookup with 198.18.0.1.

Only the OpenRouter operations accept a key. They restrict the origin and refuse redirects so a response cannot forward credentials elsewhere. When a request carries a key, log the error code instead of the exception message, which might include the key or the body.

## Deadlines and capacity

Separate deadlines distinguish a publisher that never answered from one that stopped sending a body. With one timer, a Feed that is slow to send a large body would look like one that never answered. A second queue inside a keep-alive agent would delay cancellation until a socket freed up.

`src/server/upstream/retrieval.ts` `retrieveBytes` copies the body into a buffer that holds nothing else. Callers transfer that buffer to the Reader worker, so a pooled or sliced one would detach or expose unrelated bytes.

A model can take over a minute to answer, and OpenRouter can send headers before the model finishes, so both of its deadlines are long. Checking a key is a separate operation so that a waiting User does not queue behind background requests.

Keep capacity for Feeds, Reader View and images when Stories is busy. See `src/server/upstream/retrieval.ts` `KEPT_FROM_BACKGROUND_WORK` and the [saturation test](../../tests/server/upstream/model-requests.test.ts). The Stories loop takes its worker count from the model limit. An extra worker would be refused as busy, which records nothing, and a sort could then run without most Gists.

In the December 2026 trial, before the separate flex deadline, a first pass over 241 entries including sorting took 1,009 seconds with two concurrent model requests, 293–299 with eight and 199–229 with sixteen. We chose eight. Doubling peak concurrency saved about 80 seconds on a backlog typical only at setup or after a pause. Original webpages for Gists are fetched one at a time because 133 of them took 50 seconds in all.
