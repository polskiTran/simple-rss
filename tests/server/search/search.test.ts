import { describe, expect, it } from 'vitest'
import {
  type MatchRange,
  SEARCH_RESULT_LIMIT,
  SEARCH_SUBSCRIPTION_LIMIT,
  searchParamsOf,
  searchResultsSchema,
  type SearchResults,
  type SearchScope,
} from '../../../src/shared/api.js'
import { rebuildSearchIndex } from '../../../src/server/search/search-service.js'
import { claimedDevice, Device } from '../../support/device.js'
import { startTestService, type TestService } from '../../support/service-harness.js'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

const FEED_URL = 'https://journal.example/feed'
const FEED_HEADERS = { 'content-type': 'application/rss+xml; charset=utf-8' }

const item = (guid: string, title: string, options: { pubDate?: string; summary?: string } = {}) => `
  <item>
    <guid isPermaLink="false">${guid}</guid>
    <title>${title}</title>
    <link>https://journal.example/${guid}</link>
    ${options.pubDate ? `<pubDate>${new Date(options.pubDate).toUTCString()}</pubDate>` : ''}
    ${options.summary ? `<description>${options.summary}</description>` : ''}
  </item>`

const rss = (title: string, ...items: string[]) => `<?xml version="1.0"?>
  <rss version="2.0"><channel><title>${title}</title><link>https://journal.example/</link>${items.join('')}</channel></rss>`

const COAST_URL = 'https://shore.example/feed'
const coastXml = `<?xml version="1.0"?>
  <rss version="2.0"><channel><title>The Quiet Coast</title><link>https://shore.example/</link>
    <description>Steady coastal drift studies</description>${item('tide', 'Slow water', { pubDate: '2026-08-08T06:00:00.000Z' })}
  </channel></rss>`

const stubFeed = (service: TestService, body: string, url: string = FEED_URL) =>
  service.upstream.stub(url, { headers: FEED_HEADERS, body })

async function subscribed(user: Device, service: TestService, xml: string, url: string = FEED_URL): Promise<void> {
  stubFeed(service, xml, url)
  const response = await user.post('/api/subscriptions', { url })
  expect(response.status).toBe(201)
}

const slices = (text: string, matches: readonly MatchRange[]) => matches.map(([start, end]) => text.slice(start, end))

type Answer<K extends SearchScope['kind']> = Extract<SearchResults, { scope: K }>

function search(user: Device, query: string): Promise<Answer<'everywhere'>>
function search<K extends SearchScope['kind']>(
  user: Device,
  query: string,
  scope: SearchScope & { kind: K },
): Promise<Answer<K>>
async function search(
  user: Device,
  query: string,
  scope: SearchScope = { kind: 'everywhere' },
): Promise<SearchResults> {
  const response = await user.get(`/api/search?${searchParamsOf(query, scope)}`)
  expect(response.status).toBe(200)
  const answer = searchResultsSchema.parse(await response.json())
  expect(answer.scope).toBe(scope.kind)
  return answer
}

async function foundTitles(
  user: Device,
  query: string,
  scope: SearchScope = { kind: 'everywhere' },
): Promise<string[]> {
  const answer = await search(user, query, scope)
  return 'results' in answer ? answer.results.map((result) => result.title.text) : []
}

describe('searching retained reading metadata', () => {
  it('finds Feed Items by their title, their summary, and their Feed title alike', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Morning chronology', { pubDate: '2026-08-08T07:15:00.000Z' }),
        item('b', 'Evening walk', {
          pubDate: '2026-08-07T20:00:00.000Z',
          summary: 'Notes on tidal patterns along the estuary',
        }),
      ),
    )

    expect(await foundTitles(user, 'chronology')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'estuary')).toEqual(['Evening walk'])
    expect(await foundTitles(user, 'field notes')).toEqual(['Morning chronology', 'Evening walk'])

    const [result] = (await search(user, 'chronology')).results
    expect(result).toEqual({
      feedItemId: 1,
      title: { text: 'Morning chronology', matches: [[8, 18]] },
      feedId: 1,
      feedTitle: 'Field Notes',
      publishedAt: '2026-08-08T07:15:00.000Z',
      firstSeenAt: '2026-08-08T09:00:00.000Z',
      date: '2026-08-08',
      displayTime: '07:15',
      summary: null,
      summaryRepeatsFeedContent: false,
      saved: false,
      snippet: null,
    })
  })

  it('carries a summary snippet as evidence, and none when the visible lines already show the match', async () => {
    const longSummary = `${Array.from({ length: 40 }, (_, index) => `filler${index}`).join(' ')} and at last the heron lifted`
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Evening walk', {
          pubDate: '2026-08-07T20:00:00.000Z',
          summary: 'Notes on tidal patterns along the estuary',
        }),
        item('b', 'Morning chronology', { pubDate: '2026-08-08T07:15:00.000Z' }),
        item('c', 'Long read', { pubDate: '2026-08-06T09:00:00.000Z', summary: longSummary }),
      ),
    )

    const [summaryMatch] = (await search(user, 'estuary')).results
    expect(summaryMatch?.snippet?.text).toBe('Notes on tidal patterns along the estuary')

    const [deepMatch] = (await search(user, 'heron')).results
    expect(deepMatch?.snippet?.text).toContain('the heron lifted')
    expect(deepMatch?.snippet?.text).not.toContain('filler0')

    const [titleMatch] = (await search(user, 'chronology')).results
    expect(titleMatch?.snippet).toBeNull()

    const [titleMatchBesideASummary] = (await search(user, 'walk')).results
    expect(titleMatchBesideASummary).toMatchObject({
      summary: 'Notes on tidal patterns along the estuary',
      snippet: null,
    })

    const noSummaryResults = (await search(user, 'field notes')).results
    const chronologyByFeed = noSummaryResults.find((result) => result.title.text === 'Morning chronology')
    expect(chronologyByFeed?.snippet).toBeNull()
  })

  it('says where the title and the snippet matched, as the index tokenized the line', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Notes on C++ -- and compilers', { pubDate: '2026-08-08T07:00:00.000Z' }),
        item('b', 'Chronology', { pubDate: '2026-08-08T06:00:00.000Z' }),
        item('c', '𝄞 Résumé, revised', {
          pubDate: '2026-08-08T05:00:00.000Z',
          summary: 'The résumé went out, as résumés rarely do',
        }),
      ),
    )
    const titleMarks = async (query: string) =>
      (await search(user, query)).results.map(({ title }) => slices(title.text, title.matches))

    expect(await titleMarks('c++ --')).toEqual([['C', 'compilers'], ['Chronology']])
    expect(await titleMarks('c')).toEqual([['C', 'compilers'], ['Chronology']])

    const [resume] = (await search(user, 'resume')).results
    expect(resume?.title).toEqual({ text: '𝄞 Résumé, revised', matches: [[3, 9]] })
    expect(resume?.snippet).toEqual({
      text: 'The résumé went out, as résumés rarely do',
      matches: [
        [4, 10],
        [24, 31],
      ],
    })
  })

  it('marks nothing rather than the wrong place when a Feed’s text carries the marker characters', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Private \uE000glyphs\uE001 in a title', {
          summary: 'Private \uE001glyphs\uE000 hide in plain sight',
        }),
      ),
    )

    const [result] = (await search(user, 'private')).results
    expect(result?.title).toEqual({ text: 'Private \uE000glyphs\uE001 in a title', matches: [] })
    expect(result?.snippet).toEqual({ text: 'Private \uE001glyphs\uE000 hide in plain sight', matches: [] })
  })

  it('matches calmly through typing, diacritics, and would-be operators', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Résumé of the médiathèque visit', { pubDate: '2026-08-08T07:15:00.000Z' }),
        item('b', 'Coffee AND ordering', { pubDate: '2026-08-08T06:00:00.000Z' }),
      ),
    )

    expect(await foundTitles(user, 'medi')).toEqual(['Résumé of the médiathèque visit'])
    expect(await foundTitles(user, 'resume')).toEqual(['Résumé of the médiathèque visit'])
    expect(await foundTitles(user, 'résumé')).toEqual(['Résumé of the médiathèque visit'])
    expect(await foundTitles(user, 'resume visit')).toEqual(['Résumé of the médiathèque visit'])
    expect(await foundTitles(user, 'resume espresso')).toEqual([])

    expect(await foundTitles(user, 'AND')).toEqual(['Coffee AND ordering'])
    expect(await foundTitles(user, 'coffee NOT ordering')).toEqual([])
    expect(await foundTitles(user, '"coffee')).toEqual(['Coffee AND ordering'])
    expect(await foundTitles(user, 'coffee*)^ ord')).toEqual(['Coffee AND ordering'])
    expect(await foundTitles(user, '"*() -')).toEqual([])
  })

  it('ranks a strong title match from weeks ago above a weak summary match from today', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Estuary crossings', { pubDate: '2026-07-18T08:00:00.000Z' }),
        item('b', 'Morning links', {
          pubDate: '2026-08-08T07:15:00.000Z',
          summary: 'A stray mention of the estuary among other things',
        }),
      ),
    )

    expect(await foundTitles(user, 'estuary')).toEqual(['Estuary crossings', 'Morning links'])
  })

  it('favors the recent Feed Item among comparable matches, against the id tie-break', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('new', 'Release notes', { pubDate: '2026-08-08T07:15:00.000Z' }),
        item('old', 'Release notes', { pubDate: '2026-07-18T08:00:00.000Z' }),
      ),
    )

    const { results } = await search(user, 'release')
    expect(results.map((result) => result.publishedAt)).toEqual([
      '2026-08-08T07:15:00.000Z',
      '2026-07-18T08:00:00.000Z',
    ])
    expect(results.map((result) => result.feedItemId)).toEqual([1, 2])
  })

  it('says nothing matched with an empty result, not an error', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Morning light')))

    expect(await search(user, 'nonexistent')).toEqual({
      scope: 'everywhere',
      today: '2026-08-08',
      subscriptions: [],
      results: [],
    })
  })

  it('follows metadata corrections: a retitled item and a renamed Feed', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Draft impressions', { summary: 'First thoughts' })))
    expect(await foundTitles(user, 'draft')).toEqual(['Draft impressions'])

    stubFeed(service, rss('Estuary Notes', item('a', 'Settled impressions', { summary: 'Second thoughts' })))
    service.clock.advance(60_000)
    expect((await user.post('/api/feeds/1/refresh')).status).toBe(200)

    expect(await foundTitles(user, 'settled')).toEqual(['Settled impressions'])
    expect(await foundTitles(user, 'second')).toEqual(['Settled impressions'])
    expect(await foundTitles(user, 'estuary')).toEqual(['Settled impressions'])
    expect(await foundTitles(user, 'draft')).toEqual([])
    expect(await foundTitles(user, 'first')).toEqual([])
    expect(await foundTitles(user, 'field')).toEqual([])
  })

  it('matches and attributes by the Custom Title while set, and by the reported title once cleared', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Morning chronology')))

    expect(
      (await user.put('/api/feeds/1/details', { customTitle: 'Tech Tabloid', customDescription: null })).status,
    ).toBe(200)
    expect(await foundTitles(user, 'tabloid')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'field')).toEqual([])
    const [result] = (await search(user, 'tabloid')).results
    expect(result?.feedTitle).toBe('Tech Tabloid')

    expect(
      (await user.put('/api/feeds/1/details', { customTitle: 'Morning Journal', customDescription: null })).status,
    ).toBe(200)
    expect(await foundTitles(user, 'journal')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'tabloid')).toEqual([])

    expect((await user.put('/api/feeds/1/details', { customTitle: null, customDescription: null })).status).toBe(200)
    expect(await foundTitles(user, 'field')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'tabloid')).toEqual([])
  })

  it('leaves the index on the Custom Title through a publisher rename, catching up once cleared', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Morning chronology')))
    expect(
      (await user.put('/api/feeds/1/details', { customTitle: 'Tech Tabloid', customDescription: null })).status,
    ).toBe(200)

    stubFeed(service, rss('Estuary Notes', item('a', 'Morning chronology')))
    service.clock.advance(60_000)
    expect((await user.post('/api/feeds/1/refresh')).status).toBe(200)

    expect(await foundTitles(user, 'tabloid')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'estuary')).toEqual([])

    expect((await user.put('/api/feeds/1/details', { customTitle: null, customDescription: null })).status).toBe(200)
    expect(await foundTitles(user, 'estuary')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'tabloid')).toEqual([])
  })

  it('unsubscribing takes the Custom Title with it: a retained Library item matches the reported title again', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Saved essay')))
    expect((await user.put('/api/library/1')).status).toBe(200)
    expect(
      (await user.put('/api/feeds/1/details', { customTitle: 'Tech Tabloid', customDescription: null })).status,
    ).toBe(200)

    expect((await user.delete('/api/feeds/1')).status).toBe(204)

    expect(await foundTitles(user, 'field')).toEqual(['Saved essay'])
    expect(await foundTitles(user, 'tabloid')).toEqual([])
  })

  it('rebuilds the index with the Custom Title, not the reported title', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Morning chronology')))
    expect(
      (await user.put('/api/feeds/1/details', { customTitle: 'Tech Tabloid', customDescription: null })).status,
    ).toBe(200)

    service.database.$client.exec('DELETE FROM feed_item_search')
    rebuildSearchIndex(service.database)

    expect(await foundTitles(user, 'tabloid')).toEqual(['Morning chronology'])
    expect(await foundTitles(user, 'field')).toEqual([])
  })

  it('keeps finding a Library item whose Feed the User unsubscribed', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Saved essay'), item('b', 'Passing note')))
    expect((await user.put('/api/library/1')).status).toBe(200)

    expect((await user.delete('/api/feeds/1')).status).toBe(204)

    expect(await foundTitles(user, 'passing')).toEqual([])
    expect(await foundTitles(user, 'saved essay')).toEqual(['Saved essay'])

    await service.wakeScheduler()

    const [result] = (await search(user, 'saved essay')).results
    expect([result?.title.text, result?.feedTitle, result?.saved]).toEqual(['Saved essay', 'Field Notes', true])
    expect(await foundTitles(user, 'passing')).toEqual([])
  })

  it('forgets pruned history: an expired unsaved item cannot survive in the index', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Kept'), item('b', 'Dropped')))
    stubFeed(service, rss('Field Notes', item('a', 'Kept')))

    service.clock.advance(91 * DAY_MS)
    await service.wakeScheduler()

    expect((await user.signIn()).status).toBe(200)
    expect(await foundTitles(user, 'kept')).toEqual(['Kept'])
    expect(await foundTitles(user, 'dropped')).toEqual([])
    const orphaned = service.database.$client
      .prepare("SELECT count(*) AS rows FROM feed_item_search WHERE feed_item_search MATCH 'dropped'")
      .get() as { rows: number }
    expect(orphaned.rows).toBe(0)
  })

  it('answers identically after the index is dropped and rebuilt from canonical tables', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss('Field Notes', item('a', 'Morning chronology', { summary: 'Tidal notes' }), item('b', 'Evening walk')),
    )
    expect((await user.put('/api/library/2')).status).toBe(200)

    const before = await search(user, 'notes')
    expect(before.results).toHaveLength(2)

    service.database.$client.exec('DELETE FROM feed_item_search')
    const emptied = await search(user, 'notes')
    expect(emptied.results).toEqual([])
    expect(emptied.subscriptions.map((entry) => entry.title)).toEqual(['Field Notes'])

    rebuildSearchIndex(service.database)
    expect(await search(user, 'notes')).toEqual(before)
    stubFeed(service, rss('Field Notes', item('a', 'Morning chronology, revised', { summary: 'Tidal notes' })))
    service.clock.advance(60_000)
    expect((await user.post('/api/feeds/1/refresh')).status).toBe(200)
    expect(await foundTitles(user, 'revised')).toEqual(['Morning chronology, revised'])
  })

  it('bounds every answer at the newest fifty matches', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const many = Array.from({ length: SEARCH_RESULT_LIMIT + 5 }, (_, index) =>
      item(`n${index}`, `Numbered entry ${index}`, {
        pubDate: new Date(Date.UTC(2026, 5, 1, 12, index)).toISOString(),
      }),
    )
    await subscribed(user, service, rss('Field Notes', ...many))

    const { results } = await search(user, 'numbered')
    expect(results).toHaveLength(SEARCH_RESULT_LIMIT)
    expect(results[0]?.title.text).toBe(`Numbered entry ${SEARCH_RESULT_LIMIT + 4}`)
    expect(results.at(-1)?.title.text).toBe('Numbered entry 5')
  })

  it('keeps a strong old title match inside the bound when newer weak matches would crowd it out', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const weakMatches = Array.from({ length: SEARCH_RESULT_LIMIT + 5 }, (_, index) =>
      item(`n${index}`, `Numbered entry ${index}`, {
        pubDate: new Date(Date.UTC(2026, 7, 7, 12, index)).toISOString(),
        summary: 'A stray mention of the estuary among other things',
      }),
    )
    await subscribed(
      user,
      service,
      rss('Field Notes', item('old', 'Estuary crossings', { pubDate: '2026-07-18T08:00:00.000Z' }), ...weakMatches),
    )

    const { results } = await search(user, 'estuary')
    expect(results).toHaveLength(SEARCH_RESULT_LIMIT)
    expect(results[0]?.title.text).toBe('Estuary crossings')
  })

  it("sorted newest, answers the newest fifty matches in the Digest's chronology, however strong an older one", async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const weakMatches = Array.from({ length: SEARCH_RESULT_LIMIT + 5 }, (_, index) =>
      item(`n${index}`, `Numbered entry ${index}`, {
        pubDate: new Date(Date.UTC(2026, 7, 7, 12, index)).toISOString(),
        summary: 'A stray mention of the estuary among other things',
      }),
    )
    await subscribed(
      user,
      service,
      rss('Field Notes', item('old', 'Estuary crossings', { pubDate: '2026-07-18T08:00:00.000Z' }), ...weakMatches),
    )

    const response = await user.get(`/api/search?${searchParamsOf('estuary', { kind: 'everywhere' }, 'newest')}`)
    const answer = searchResultsSchema.parse(await response.json())
    expect('results' in answer ? answer.results.map((result) => result.title.text) : []).toEqual(
      Array.from({ length: SEARCH_RESULT_LIMIT }, (_, index) => `Numbered entry ${SEARCH_RESULT_LIMIT + 4 - index}`),
    )
  })

  it('does not let a broken publisher clock crowd the bound from the future', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const futureItem = item('z', 'Numbered entry future', { pubDate: '2999-01-01T00:00:00.000Z' })
    await subscribed(user, service, rss('Field Notes', futureItem))

    service.clock.advance(2 * HOUR_MS)
    const many = Array.from({ length: SEARCH_RESULT_LIMIT + 5 }, (_, index) =>
      item(`n${index}`, `Numbered entry ${index}`, {
        pubDate: new Date(Date.UTC(2026, 7, 8, 10, index)).toISOString(),
      }),
    )
    stubFeed(service, rss('Field Notes', futureItem, ...many))
    expect((await user.post('/api/feeds/1/refresh')).status).toBe(200)

    const { results } = await search(user, 'numbered')
    expect(results).toHaveLength(SEARCH_RESULT_LIMIT)
    expect(results.map((entry) => entry.title.text)).not.toContain('Numbered entry future')
    expect(results[0]?.title.text).toBe(`Numbered entry ${SEARCH_RESULT_LIMIT + 4}`)
    expect(results.at(-1)?.title.text).toBe('Numbered entry 5')
  })

  it('jumps to Subscriptions by effective title and domain, in the same response as the items', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Morning chronology')))
    await subscribed(user, service, coastXml, COAST_URL)

    const byTitle = await search(user, 'field')
    expect(byTitle.subscriptions).toMatchObject([
      { feedId: 1, title: 'Field Notes', domain: 'journal.example', homePageUrl: 'https://journal.example/' },
    ])
    expect(byTitle.subscriptions[0]?.cadence).toHaveLength(30)
    expect(byTitle.subscriptions[0]?.cadence.reduce((sum, count) => sum + count, 0)).toBe(1)
    expect(byTitle.results.map((result) => result.title.text)).toEqual(['Morning chronology'])

    const byDomain = await search(user, 'shore.example')
    expect(byDomain.subscriptions.map((entry) => entry.title)).toEqual(['The Quiet Coast'])

    expect((await search(user, 'QUIET')).subscriptions.map((entry) => entry.title)).toEqual(['The Quiet Coast'])
    expect((await search(user, 'fïeld')).subscriptions.map((entry) => entry.title)).toEqual(['Field Notes'])
    expect((await search(user, 'quiet chronology')).subscriptions).toEqual([])
  })

  it('draws no jump-to entry from a word that only the Feed Description carries', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, coastXml, COAST_URL)

    expect(await search(user, 'drift')).toEqual({
      scope: 'everywhere',
      today: '2026-08-08',
      subscriptions: [],
      results: [],
    })
  })

  it('jumps by the Custom Title while set, not the reported title', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Morning chronology')))
    expect(
      (await user.put('/api/feeds/1/details', { customTitle: 'Tech Tabloid', customDescription: null })).status,
    ).toBe(200)

    expect((await search(user, 'tabloid')).subscriptions.map((entry) => entry.title)).toEqual(['Tech Tabloid'])
    expect((await search(user, 'field')).subscriptions).toEqual([])
  })

  it('keeps an unsubscribed Feed out of the jump-to group while its saved Feed Items still answer', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Saved essay')))
    expect((await user.put('/api/library/1')).status).toBe(200)
    expect((await user.delete('/api/feeds/1')).status).toBe(204)

    const answer = await search(user, 'field')
    expect(answer.subscriptions).toEqual([])
    expect(answer.results.map((result) => result.title.text)).toEqual(['Saved essay'])
  })

  it('caps the jump-to group everywhere, and leaves it whole where it is the answer: the Feeds screen', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const letters = ['E', 'C', 'G', 'A', 'F', 'B', 'D']
    expect(letters.length).toBeGreaterThan(SEARCH_SUBSCRIPTION_LIMIT)
    for (const letter of letters) {
      await subscribed(user, service, rss(`Harbor ${letter}`), `https://harbor-${letter.toLowerCase()}.example/feed`)
    }

    const inListOrder = [...letters].sort().map((letter) => `Harbor ${letter}`)
    const everywhere = await search(user, 'harbor')
    expect(everywhere.subscriptions.map((entry) => entry.title)).toEqual(
      inListOrder.slice(0, SEARCH_SUBSCRIPTION_LIMIT),
    )
    const feedsScreen = await search(user, 'harbor', { kind: 'subscriptions' })
    expect(feedsScreen.subscriptions.map((entry) => entry.title)).toEqual(inListOrder)
  })

  it('scoped to an opened Feed, answers only its items, names the Feed, and offers no jump', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss('Field Notes', item('a', 'Slow morning', { pubDate: '2026-08-08T07:15:00.000Z' })),
    )
    await subscribed(user, service, coastXml, COAST_URL)
    expect(
      (await user.put('/api/feeds/2/details', { customTitle: 'Shore Letters', customDescription: null })).status,
    ).toBe(200)

    expect(await foundTitles(user, 'slow')).toEqual(['Slow morning', 'Slow water'])

    const scoped = await search(user, 'slow', { kind: 'feed', feedId: 2 })
    expect(scoped.feed.title).toBe('Shore Letters')
    expect(scoped.results.map((result) => result.title.text)).toEqual(['Slow water'])
    const byFeedTitle = await search(user, 'shore', { kind: 'feed', feedId: 2 })
    expect(byFeedTitle.results.map((result) => result.title.text)).toEqual(['Slow water'])
    expect(byFeedTitle).not.toHaveProperty('subscriptions')
  })

  it('scoped to the Library, answers only saved Feed Items, in the order everywhere gives them', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(
      user,
      service,
      rss(
        'Field Notes',
        item('a', 'Estuary crossings', { pubDate: '2026-07-18T08:00:00.000Z' }),
        item('b', 'Morning links', {
          pubDate: '2026-08-08T07:15:00.000Z',
          summary: 'A stray mention of the estuary among other things',
        }),
        item('c', 'Estuary tides', { pubDate: '2026-08-01T08:00:00.000Z' }),
      ),
    )
    expect((await user.put('/api/library/1')).status).toBe(200)
    expect((await user.put('/api/library/2')).status).toBe(200)

    expect(await foundTitles(user, 'estuary')).toEqual(['Estuary tides', 'Estuary crossings', 'Morning links'])
    expect(await search(user, 'estuary', { kind: 'saved' })).toMatchObject({
      scope: 'saved',
      results: [{ title: { text: 'Estuary crossings' } }, { title: { text: 'Morning links' } }],
    })
  })

  it('scoped to the Feeds screen, answers with Subscriptions alone', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, coastXml, COAST_URL)

    expect(await foundTitles(user, 'coast')).toEqual(['Slow water'])

    const scoped = await search(user, 'coast', { kind: 'subscriptions' })
    expect(scoped.subscriptions.map((match) => match.title)).toEqual(['The Quiet Coast'])
    expect(scoped).not.toHaveProperty('results')
  })

  it('refuses a scope it cannot honor: a Feed not subscribed to is not found, two scopes at once is a bad request', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    await subscribed(user, service, rss('Field Notes', item('a', 'Slow morning')))

    expect((await user.get('/api/search?q=slow&feed=9')).status).toBe(404)
    expect((await user.get('/api/search?q=slow&feed=1e0')).status).toBe(400)
    expect((await user.get('/api/search?q=slow&feed=1&in=saved')).status).toBe(400)
    expect((await user.get('/api/search?q=slow&in=digest')).status).toBe(400)
    expect((await user.get('/api/search?q=slow&sort=oldest')).status).toBe(400)

    expect((await user.put('/api/library/1')).status).toBe(200)
    expect((await user.delete('/api/feeds/1')).status).toBe(204)
    expect((await user.get('/api/feeds/1')).status).toBe(404)
    expect((await user.get('/api/search?q=slow&feed=1')).status).toBe(404)
    expect(await foundTitles(user, 'slow', { kind: 'saved' })).toEqual(['Slow morning'])
  })

  it('refuses a missing, empty, or oversized query as a bad request', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    expect((await user.get('/api/search')).status).toBe(400)
    expect((await user.get('/api/search?q=')).status).toBe(400)
    expect((await user.get(`/api/search?q=${'a'.repeat(300)}`)).status).toBe(400)
  })

  it('is closed to anyone without a session and never cached', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const stranger = new Device(service)

    expect((await stranger.get('/api/search?q=anything')).status).toBe(401)

    const answered = await user.get('/api/search?q=anything')
    expect(answered.status).toBe(200)
    expect(answered.headers.get('cache-control')).toBe('no-store')
  })
})
