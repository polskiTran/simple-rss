# Record imported Subscriptions before their first retrieval

Checking 136 Feeds inside one OPML Import kept the request open for minutes. One outage could leave a Feed missing with nothing to retry. Recording valid Subscriptions first lets normal polling retry them. A Feed that never answers stays listed. The User sees a preview when subscribing by hand (ADR 0012).

Two addresses can turn out to identify one Feed only after retrieval. The [poll](../../src/server/subscriptions/feed-poll.ts) moves the duplicate's addresses to the existing Feed and deletes only its Subscription. Its Feed Items stay where they are for Retention to judge, so a save is never lost.
