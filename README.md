# Simple RSS

> Work in progress. Expect a lot of breaking changes and rapid improvements.

Simple RSS is an opinionated RSS reader for intentional reading. It is designed as an open-source template that one person can deploy and access from any modern phone or laptop browser.

## Motivation

*The need for content curation*: RSS is a great way to follow blogs and news. It allows you to escape from the algorithm of social media. As much as I love discovering new visual and wholesome content, I think there's value to slowing down and curating your source of information. 

*The need for a calm reader*: Many readers eventually adopt an inbox-like system of read/unread status, which turns feed posts into "rss debts" that keep accumulating into a grave yeard of unread post.

## Philosophy

- **no read/unread state**: I dont want to see un read badge as it gets out of hand pretty quick
- **Digest**: Feed Items are grouped by date and ordered chronologically without ranking.
- **Stories**: Optional. The same Digest, but the last 36 hours are grouped by what they are about. Nothing is ranked or hidden.
- **Saved**: Home to your saved feed items.
- **Reader**: Read your feed item right here (powered by [defuddle](https://github.com/kepano/defuddle))
- **One user, one installation.**

## Stories

Stories is a Layout of the Digest. A model you choose sorts the last 36 hours into Topics, puts posts about the same thing next to each other, and writes one line under a title saying what the post is about. Everything a model wrote is in italic. Titles are always the publisher's own.

It is off until you add an [OpenRouter](https://openrouter.ai) key and a model in Settings. The rest of the reader works the same without it.

Once it is on, the title, opening text and Feed of each new Feed Item are sent to OpenRouter and to the company that runs the model. When a Feed sends only a line or two, the opening text comes from the original page. What you save is not sent.

You pay OpenRouter for it. With `gemini-helium`, sorting 133 Feed Items cost about $0.05. At some 90 Feed Items a day, that works out to roughly $13 a month in all. It pauses when you haven't opened Stories for 7 days.

## Architecture

Simple RSS is a server-authoritative application packaged as one portable Docker image:

```text
Browser
   │
   ▼
Simple RSS service
├── React/Vite client
├── Hono/Node API
├── Feed scheduler
├── Defuddle Reader extraction
└── SQLite ──► persistent /app/data volume
```

Railway is the initially supported managed deployment. One always-running service hosts the client, API, scheduler, and Reader extraction; one persistent volume stores SQLite. The same image remains suitable for other Docker hosts.

The stack is TypeScript, React, Base UI, Vite, Hono, Tailwind CSS, Zod, Drizzle, `better-sqlite3`, SQLite FTS5, and Defuddle. The repository will remain one pnpm package until a real second deployable requires another boundary.

See [the architecture document](docs/ARCHITECTURE.md) for the complete design.

## Running it

```sh
pnpm install
export SETUP_SECRET="$(openssl rand -base64 32)"   # claims the installation once
export PUBLIC_ORIGIN="http://localhost:5173"       # canonical URL this installation answers on
pnpm dev          # Vite on :5173, server on :8080
pnpm test         # server against real temporary SQLite, client in jsdom
pnpm test:browser # real Chromium against the built client
pnpm test:smoke   # builds the image and exercises the container (needs Docker)
```

Some sandboxes resolve every hostname to `198.18.0.1`. Set `ALLOW_RESERVED_FETCH_DESTINATIONS=true` so feed fetches may use the `198.18.0.0/15` benchmarking range. No other private or reserved range is allowed. When `NODE_ENV` is `production`, the server ignores the variable and logs a warning at startup.

[Deployment, configuration, and operational commands](docs/DEPLOYMENT.md).

## Domain and decisions

- [Domain language](CONTEXT.md)
- [Architecture decisions](docs/adr/)

