# Check a Feed added by hand before recording its Subscription

Unlike OPML Import (ADR 0007), the User can correct one address immediately. A [preview](../../tests/server/subscriptions/feed-preview.test.ts) can also reveal a Feed that stopped publishing years ago. Offer a retry on failure.

We rejected a "Subscribe anyway" option for an address that does not answer. A Feed the server cannot reach now, because the site is gone or refuses the server's address, rarely starts answering. A retry covers a passing outage.

Checking again at subscription time costs a second retrieval. Trusting the preview would require a server cache or accepting Feed Items from the client.

Previewing a web page can cost six retrievals, one for the page and five for its Declared Feeds. Only the preview reads pages. A page address in an OPML file is recorded and then fails as unsupported content when polled.
