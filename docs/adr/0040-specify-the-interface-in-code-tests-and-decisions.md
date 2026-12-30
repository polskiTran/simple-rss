# Keep the interface specification in code and tests

Written screen descriptions and lists of primitives drifted as the interface changed. One list claimed that a test checked it after the check had been removed. An agent that reads such a document first builds on decisions the code has reversed. The client and its tests remain authoritative. [DESIGN.md](../../DESIGN.md) explains how to make visual choices the tests leave open and points to the stylesheets and components for exact values. The cost is that no single document shows the whole interface. Screenshots from the `verify-simple-rss` skill do.

ADRs explain tradeoffs that are hard to recover from the implementation. Each describes the current decision. Rewrite it when the decision changes and remove it when the decision is reversed. Git keeps the history.

In December 2026 nine fresh agents answered one design question about Stories with full, shortened or minimal documentation, three with each. Without the ADRs none found the timings of the concurrency trial, which exist only in ADR 0005. With shortened ones two of three missed the reserved capacity, which is in the code. Measurements therefore stay in prose and hard-to-find code gets a link. The trial asked one question and tested no coding, so it does not show how much documentation is best.

A cap on document length was rejected because it removes reasoning as readily as description.
