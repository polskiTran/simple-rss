import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  digestSchema,
  LIBRARY_PAGE_SIZE,
  librarySchema,
  MAX_FEED_TITLE_LENGTH,
  modelAccessSchema,
  SEARCH_SUBSCRIPTION_LIMIT,
  searchResultsSchema,
  storiesSchema,
} from '../../src/shared/api.js'
import { entriesOf } from '../../src/client/screens/held-stories.js'
import { install } from '../../src/client/dev/worst-case.js'

const realFetch = window.fetch

async function mocked(dataset: string, path: string, state = ''): Promise<unknown> {
  window.history.replaceState(null, '', `/?data=${dataset}&stories=${state}`)
  install()
  const response = await window.fetch(path)
  return response.json()
}

describe('the dev worst-case mock', () => {
  beforeEach(() => sessionStorage.clear())
  afterEach(() => {
    window.fetch = realFetch
    document.body.replaceChildren()
  })

  it('pages the huge Library at the shared page size', async () => {
    const library = librarySchema.parse(await mocked('huge', '/api/library'))

    expect(library.items).toHaveLength(LIBRARY_PAGE_SIZE)
  })

  it('cuts the longest Feed Item title at the shared title bound', async () => {
    const digest = digestSchema.parse(await mocked('worst', '/api/digest'))
    const longest = Math.max(...digest.groups.flatMap((group) => group.items.map((item) => item.title.length)))

    expect(longest).toBe(MAX_FEED_TITLE_LENGTH)
  })

  it.each(['q=hi', 'q=hi&in=saved', 'q=hi&in=subscriptions', 'q=hi&feed=1'])(
    'answers a Search for %s in the Search response shape',
    async (query) => {
      const answered = searchResultsSchema.parse(await mocked('worst', `/api/search?${query}`))

      expect('results' in answered ? answered.results : answered.subscriptions).not.toHaveLength(0)
    },
  )

  it.each([
    ['empty', 'unconfigured'],
    ['worst', 'configured'],
  ])('answers the OpenRouter key and model for %s as %s', async (dataset, kind) => {
    const access = modelAccessSchema.parse(await mocked(dataset, '/api/settings/model-access'))

    expect(access.kind).toBe(kind)
  })

  it.each(['typical', 'worst', 'huge', 'one'])(
    'arranges %s in the Stories response shape, each entry once',
    async (dataset) => {
      const stories = storiesSchema.parse(await mocked(dataset, '/api/stories'))
      const ids = entriesOf(stories).map(({ feedItemId }) => feedItemId)

      expect(ids).not.toHaveLength(0)
      expect(new Set(ids).size).toBe(ids.length)
    },
  )

  it('carries the worst that Stories can hold', async () => {
    const stories = storiesSchema.parse(await mocked('worst', '/api/stories'))
    if (stories.kind !== 'arranged') throw new Error('the worst case has no arrangement')
    const all = stories.topics.flatMap((topic) => topic.stories)

    expect(stories.topics.length).toBeGreaterThanOrEqual(30)
    expect(Math.max(...all.map(({ publishers }) => publishers.length))).toBeGreaterThanOrEqual(10)
    expect(all.some(({ publishers, sentence }) => publishers.length > 1 && sentence === null)).toBe(true)
    expect(entriesOf(stories).some(({ gist }) => gist === null)).toBe(true)
    expect(Math.max(...entriesOf(stories).map(({ gist }) => gist?.length ?? 0))).toBeGreaterThanOrEqual(300)
  })

  it.each([
    ['key-refused', { kind: 'arranged', failure: { reason: 'key-refused' } }],
    ['out-of-credits', { kind: 'arranged', failure: { reason: 'out-of-credits' } }],
    ['model-unavailable', { kind: 'arranged', failure: { reason: 'model-unavailable' } }],
    ['no-answer', { kind: 'arranged', failure: { reason: 'no-answer' } }],
    ['unusable-answer', { kind: 'arranged', failure: { reason: 'unusable-answer' } }],
    ['no-key', { kind: 'unconfigured' }],
    ['nothing', { kind: 'arranged', notYetSorted: [], topics: [] }],
    ['first-run', { kind: 'arranged', sortedAt: null, topics: [] }],
  ])('opens Stories in the state %s by address', async (state, expected) => {
    expect(storiesSchema.parse(await mocked('typical', '/api/stories', state))).toMatchObject(expected)
  })

  it('opens Stories without a Feed by address', async () => {
    expect(await mocked('typical', '/api/feeds', 'no-feeds')).toEqual({ subscriptions: [] })
  })

  it('fills the Jump-to Group from its own Feeds, up to the shared limit', async () => {
    const answered = searchResultsSchema.parse(await mocked('huge', '/api/search?q=hi'))

    expect(answered.scope === 'everywhere' && answered.subscriptions).toHaveLength(SEARCH_SUBSCRIPTION_LIMIT)
  })
})
