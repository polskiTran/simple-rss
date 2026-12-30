# Simple RSS

> Work in progress. Expect a lot of breaking changes and rapid improvements.

Simple RSS is an opinionated RSS reader for intentional reading. It is designed as an open-source template that one person can deploy and access from any modern phone or laptop browser.

## Motivation

I like discovering new writing on social media, but I want to choose which publications I follow and read them at my own pace. Unread counts make a week away feel like a debt. Simple RSS has no read or unread state.

## Reading

- Browse the **Digest** by day, in chronological order.
- Save Feed Items to your **Library**.
- Open a Feed Item in **Reader View**, powered by [Defuddle](https://github.com/kepano/defuddle).

## Stories

Stories is an optional Digest layout. A model groups the last 36 hours of Feed Items by Topic and Story without ranking or hiding them. Publisher titles stay upright. Italics distinguish model-written text, including a one-sentence Gist when available.

Stories stays off until you add an [OpenRouter](https://openrouter.ai) key and a model in Settings. The rest of the reader works the same without it.

OpenRouter and your chosen provider receive titles and opening text, which can come from the Original webpage. This can include Feed Items already in your Digest when you enable Stories. Sorting uses all entries in the window. Your Library membership stays private. See [what goes to OpenRouter](docs/ARCHITECTURE.md#what-is-sent-to-openrouter).

OpenRouter charges for these requests. Cost depends on your model, your Feeds and how often new entries arrive. Set a credit limit on the key.

## Architecture

One Docker image runs the web app, API and background work with SQLite on a persistent volume. Railway is the documented host. The same image runs on other Docker hosts. See [how the service fits together](docs/ARCHITECTURE.md).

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

For development environments with reserved DNS addresses, see [configuration](docs/DEPLOYMENT.md#configuration).

[Deployment, configuration, and operational commands](docs/DEPLOYMENT.md).

## Working on it

- [Domain language](CONTEXT.md)
- [Choices and constraints by area](docs/internals/)
- [Interface design](DESIGN.md)

