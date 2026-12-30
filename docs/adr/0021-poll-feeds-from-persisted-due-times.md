# Poll from persisted due times and separate local failures from Feed Availability

Persisting due times makes catch-up after a restart an ordinary poll. A [stable offset](../../src/server/subscriptions/polling-schedule.ts) spreads Feeds on the same Polling Interval without rescheduling them on every restart. A separate queue would add another service to run.

A busy installation or a cancelled request says nothing about a publisher. [Move the due time forward](../../src/server/subscriptions/feed-availability.ts) even on a local error so one Feed cannot starve the others. Publisher failures slow polling but never remove a Subscription. Address, DNS, redirect and connection failures all appear as unreachable because the User cannot act on the difference. Timeouts, size, content type, HTTP errors and invalid Feeds stay distinct.

[Commit a poll](../../src/server/subscriptions/feed-poll.ts) only while the Subscription exists. Otherwise work in flight could undo an unsubscribe. Sweep after polling so Retention sees the latest Feed Window. Keep query strings out of logs because a Feed URL can contain a private token.
