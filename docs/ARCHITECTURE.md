# Simple RSS architecture

One User can read on several devices. Keeping Subscriptions, Feed Items and the Library on the server avoids synchronizing local databases (ADR 0001). The private client needs no public search indexing, so the same service can serve it as static files.

```text
Browser (React)
   │  same-origin requests
Node service
   ├─ HTTP API, authentication and static files
   ├─ Feed polling and Retention
   ├─ Reader extraction, image proxy and Search
   ├─ Optional Stories processing
   └─ Retrieval for outbound HTTP
   │
SQLite on one persistent volume
```

## Where to look

- [Startup and service lifetimes](../src/server/service.ts) · [HTTP composition](../src/server/app.ts) · [shared API contract](../src/shared/api.ts)
- [Migrations](../src/server/persistence/migrations.ts) · [dependency boundaries](../tests/server/architecture.test.ts) · [import restrictions](../biome.jsonc)
- [Domain terms](../CONTEXT.md) · [decisions](adr/) · [design rationale](../DESIGN.md) · [operations](DEPLOYMENT.md)

## Single-instance consequences

One service owns the volume, background work and in-memory limits. Deployments briefly interrupt service while the volume moves (ADR 0002). Adding replicas would require coordinating those responsibilities. The User controls upgrades and backups.

## Product boundaries

The Digest and Stories leave the choice of what to read to the User. There is no unread count, relevance ranking of the Digest or telemetry. The installation provides no public integration API, offline synchronization or multi-user accounts.

## What is sent to OpenRouter

Stories is optional. Saving a key or model [checks both with OpenRouter](../src/server/stories/openrouter.ts) before storing them. The check sends no reading material.

Once configured, Stories can process entries from the current 36-hour window, including entries already present at setup. [Copies share an entry](../src/server/stories/entries.ts), so a recent copy can bring an earlier original into the window.

- A [Gist request](../src/server/stories/gists.ts) includes the Feed Item title, the publisher's Feed title and the [opening text and its source](../src/server/stories/gist-material.ts). A short Feed entry can cause a fetch of the Original webpage. An unanswered request can be retried.
- A [sort](../src/server/stories/sorting.ts) includes entry IDs, titles, publisher hosts, available Gists, current Topics and assignments.

These requests go through OpenRouter to the model provider. Simple RSS asks for providers that decline data collection but cannot verify their practices. It sends no separate fields for links, images, Discussions, Custom Titles, Subscriptions or Library membership. Publisher text can itself contain identifying information.

Removing the key stops new model requests. Unsubscribing excludes the Feed from future work, though a Gist already in preparation can still be sent. In-flight answers may still be stored. Opening Stories or saving a key or model resets the seven-day timer for background processing. The [manual trial](DEPLOYMENT.md#operational-commands) can still incur charges.

The JSON export omits the key. **Database backups contain the key in plain text.**
