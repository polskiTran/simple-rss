# Blend match quality with recency in Search

A strong title match from weeks ago should beat a weak summary match from this morning. Chronological order alone would make Search a filter. Match quality alone leaves ties, because Feeds repeat titles such as "release notes" and the recent one is almost always the one sought. A boost for saved Feed Items was rejected because each result already shows whether it is saved.

The blended order lacks a stable cursor, so [Search](../../src/server/search/) returns a bounded set. Someone who misses within it should refine the search rather than page through it. Newest first selects from all matches. Reordering only the highest scoring ones could hide newer results. Search deliberately leaves out extracted Original webpages. Indexing them would mean storing them, and Reader View is meant to keep nothing (ADR 0020).
