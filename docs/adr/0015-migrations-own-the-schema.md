# Keep migrations append-only and use Drizzle for query types

[Released migrations](../../src/server/persistence/migrations.ts) cannot change order, version or SQL. Correct a mistake with another migration. Otherwise installations upgrading from different versions can end up with different schemas. Refuse a database newer than the running version, including after a rollback.

Explicit SQL gives us control over constraints, indexes and upgrades. The cost is declaring columns again for [Drizzle](../../src/server/persistence/schema.ts). The [column check](../../tests/server/persistence/schema-columns.test.ts) compares the two. Constraints and indexes exist only in the migrations, so the Drizzle schema does not show them.

Qualify columns inside correlated subqueries in plain SQL. Drizzle can remove the outer table qualifier when there is no join, silently turning the lookup into a comparison within one table.
