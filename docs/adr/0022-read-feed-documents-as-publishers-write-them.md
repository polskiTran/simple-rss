# Preserve Feed Item identity across publisher corrections

Prefer a publisher ID, then a link, then a fingerprint of title and publication time. Publishers often correct summaries. Including the summary would turn a correction into a new Feed Item and separate it from its save.

Tolerate [common publisher mistakes](../../tests/server/ingestion/feed-document.test.ts) within the input limits of ADR 0024. A Feed that gives its own address as its Feed Home Page would link readers back to XML. A Feed that has moved often still names its old address, over HTTP or with a trailing slash, so compare loosely against the entered and last stored addresses as well as the final one. Treating an opaque RSS identifier as a relative link would invent a destination. Hacker News and Lobsters put a Discussion in `<comments>`. WordPress puts the Feed Item's own page there, which adds nothing.

A complete response replaces cached validators, so one the publisher stopped sending is never replayed. A 304 keeps the ones it leaves out, so later requests stay conditional. OPML exporters disagree on the case of attribute names such as `xmlUrl`. OPML export uses the resolved address so a fresh installation can follow the Feed directly.
