# Assign calendar days in the installation timezone

Phone and laptop can be in different timezones. Grouping instants in each browser would give them different Digests. The server assigns a day key using the stored chronology (ADR 0011). Format that key in UTC so the browser cannot shift it again.

A page or a Feed converts many instants at once. `src/server/calendar.ts` caches when each day begins so that `Intl` runs once per day rather than once per Feed Item.

The `CROSS JOIN` in `src/server/digest/cadence-window.ts` fixes the join order. We do not collect planner statistics, so with a plain join SQLite could walk every Feed Item once per day.
