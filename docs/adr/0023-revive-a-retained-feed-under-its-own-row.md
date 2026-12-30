# Reuse a retained Feed on resubscription

A saved Feed Item needs its original Feed for attribution even after the User unsubscribes. Reuse that Feed when subscribing again, with fresh preferences because the old ones belonged to the deleted Subscription.

Look up aliases first, then the Feed's own addresses. A Feed merged into another (ADR 0007) loses its aliases to the surviving Feed, but its own row keeps those addresses and they are unique. Without the second lookup, subscribing to one again would fail.
