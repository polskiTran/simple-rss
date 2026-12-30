# Treat publisher content and model output as untrusted

Retrieval bounds the document in transit (ADR 0005). Parsing and rendering need their own limits. We reject even otherwise valid Feeds with document type declarations, such as RSS 0.91 files, to avoid processing publisher-defined entities in [Feed](../../tests/server/subscriptions/subscriptions.test.ts) and [OPML](../../tests/server/subscriptions/opml.test.ts) input.

Both Reading Sources use the [Markdown policy](../../src/server/markdown/markdown-policy.ts). Rebuilding from known nodes excludes raw HTML and unfamiliar constructs by default. Limit individual bodies as well as the enclosing Feed so that one hostile entry cannot monopolise conversion. Truncate the tree before serialization so links and code blocks stay intact. Do not align table pipes, because padding repeats the widest cell's width on every row. Signing image addresses at delivery can make the response longer than the stored text.

Each Gist request isolates one entry so a publisher cannot influence another entry's Gist. Sending several together would cost less. Sorting needs all entries together. The server checks placements (ADR 0041) and the client treats model text as plain text. A misleading grouping remains possible.
