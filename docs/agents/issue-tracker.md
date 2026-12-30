# GitHub Issues

Use `gh` on `polskiTran/simple-rss` for issues and specs. Read the comments and [triage labels](triage-labels.md) with each issue.

**PRs as a request surface: no.**

## Wayfinder

The map is the issue labelled `wayfinder:map`. Its body holds Notes, Decisions so far and Fog. Use GitHub sub-issues for tickets, with `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` or `wayfinder:task`. If sub-issues are unavailable, use a task list on the map and put `Part of #<map>` on each ticket.

Use GitHub issue dependencies for blockers. The dependency API takes the blocking issue's database ID, not its number. If unavailable, use `Blocked by: #<n>` in the ticket.

Take the first open, unassigned ticket in map order without an open blocker. Assign it to the developer driving the session. On resolution, record the answer when closing the ticket and link to it from the map.
