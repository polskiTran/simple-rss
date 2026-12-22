import { DEFAULT_MODEL, storiesSchema, type Stories } from '../../src/shared/api.js'
import { claimedDevice } from './device.js'
import { FakeOpenRouter, itemsAsked, sortingAnswer, type AskedCompletion } from './fake-openrouter.js'
import { startTestService, type HarnessOptions, type TestService } from './service-harness.js'
import type { FixtureResponse } from './upstream-fixtures.js'

export const STORIES_KEY = 'sk-or-v1-stories-key-4f2a'

export const MODEL_ACCESS_PATH = '/api/settings/model-access'

export const HOUR_MS = 60 * 60 * 1_000

export const LONG_TEXT = 'The survey crew measured the river at dawn and wrote the depth down. '.repeat(10).trim()

export interface PublishedItem {
  readonly guid: string
  readonly title?: string
  readonly link?: string
  readonly comments?: string
  readonly summary?: string
  readonly content?: string
  readonly hoursAgo?: number
}

export function itemUrl(guid: string): string {
  return `https://journal.example/${guid}`
}

export function feedUrl(feed: string): string {
  const [publisher, path = 'feed'] = feed.split('/')
  return `https://${publisher}.example/${path}`
}

export function articlePage(text: string) {
  return {
    headers: { 'content-type': 'text/html; charset=utf-8' },
    body: `<!doctype html><html><head><title>Page</title></head><body><main><article><h1>Page</h1><p>${text}</p></article></main></body></html>`,
  } satisfies FixtureResponse
}

const tag = (name: string, value: string | undefined) =>
  value === undefined ? '' : `<${name}><![CDATA[${value}]]></${name}>`

export function publish(service: TestService, feed: string, items: readonly PublishedItem[], feedTitle = feed): void {
  const now = service.clock.now().getTime()
  service.upstream.stub(feedUrl(feed), {
    headers: { 'content-type': 'application/rss+xml' },
    body: `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>${feedTitle}</title>${items
      .map(
        ({
          guid,
          title,
          link,
          comments,
          summary,
          content,
          hoursAgo = 1,
        }) => `<item><guid isPermaLink="false">${guid}</guid>
          ${tag('title', title)}${tag('link', link)}${tag('comments', comments)}${tag('description', summary)}${tag('content:encoded', content)}
          <pubDate>${new Date(now - hoursAgo * HOUR_MS).toUTCString()}</pubDate></item>`,
      )
      .join('')}</channel></rss>`,
  })
}

export async function startStories(options: HarnessOptions = {}) {
  const service = await startTestService(options)
  const openRouter = new FakeOpenRouter(service.upstream).issue(STORIES_KEY).offer(DEFAULT_MODEL)
  const user = await claimedDevice(service)

  const saveKey = async (key = STORIES_KEY) => {
    const saved = await user.put(MODEL_ACCESS_PATH, { key, model: DEFAULT_MODEL })
    if (saved.status !== 200) throw new Error(`could not save the key: ${await saved.text()}`)
  }
  const subscribe = async (feed: string, items: readonly PublishedItem[], feedTitle?: string) => {
    publish(service, feed, items, feedTitle)
    const subscribed = await user.post('/api/subscriptions', { url: feedUrl(feed) })
    if (subscribed.status !== 201) throw new Error(`could not subscribe: ${await subscribed.text()}`)
  }
  const open = async () => {
    const opened = await user.get('/api/stories')
    if (opened.status !== 200) throw new Error(`could not open Stories: ${await opened.text()}`)
    return arrangedIn(storiesSchema.parse(await opened.json()))
  }
  await saveKey()
  return { service, openRouter, user, saveKey, subscribe, open }
}

export type ArrangedStories = Extract<Stories, { kind: 'arranged' }>

function arrangedIn(stories: Stories): ArrangedStories {
  if (stories.kind !== 'arranged') throw new Error('Stories has no key')
  return stories
}

export function titled(titles: readonly string[], hoursAgo = 1): PublishedItem[] {
  return titles.map((title) => ({ guid: title, title, content: `<p>${title} ${LONG_TEXT}</p>`, hoursAgo }))
}

export function arranging(
  topics: Readonly<Record<string, readonly (readonly string[])[]>>,
  sentence = '',
): (asked: AskedCompletion) => FixtureResponse {
  return (asked) => {
    const idByTitle = new Map(itemsAsked(asked).map(({ id, title }) => [title, id]))
    const keys = new Map(Object.keys(topics).map((name, index) => [name, currentKeyOf(asked, name) ?? `n${index}`]))
    return sortingAnswer(
      Object.fromEntries([...keys].map(([name, key]) => [key, name])),
      Object.entries(topics).flatMap(([name, stories]) =>
        stories.map((titles) => ({
          topic: keys.get(name) ?? '',
          items: titles.map((title) => idByTitle.get(title) ?? -1),
          sentence,
        })),
      ),
    )
  }
}

export function currentKeyOf(asked: AskedCompletion, name: string): string | undefined {
  return new RegExp(`^(t\\d+) "${name}" \\(`, 'm').exec(asked.messages[1].content)?.[1]
}

export function shapeOf({ topics, notYetSorted }: ArrangedStories) {
  const titles = (entries: readonly { readonly title: string }[]) => entries.map(({ title }) => title)
  return {
    topics: topics.map(({ name, stories }) => [name, stories.map(({ entries }) => titles(entries))]),
    notYetSorted: titles(notYetSorted),
  }
}

export interface StoredGist {
  readonly title: string | null
  readonly outcome: string
  readonly text: string | null
  readonly attempted_at: string
}

export function storedGists(service: TestService): readonly StoredGist[] {
  return service.database.$client
    .prepare<[], StoredGist>(
      `SELECT title, outcome, text, attempted_at
       FROM gists JOIN feed_items ON feed_items.id = gists.feed_item_id ORDER BY feed_items.id`,
    )
    .all()
}

export function askedAbout(asked: { readonly messages: readonly [unknown, { readonly content: string }] }): string {
  return /^Title: (.*)$/m.exec(asked.messages[1].content)?.[1] ?? ''
}
