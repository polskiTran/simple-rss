import { describe, expect, it } from 'vitest'
import { entriesOf, readEntries, type Entry, type EntryFeedItem } from '../../../src/server/stories/entries.js'
import { HOUR_MS, itemUrl, LONG_TEXT, startStories } from '../../support/stories.js'

const NOW = new Date('2026-08-08T09:00:00.000Z')

const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS).toISOString()

function item(id: number, fields: Partial<EntryFeedItem> = {}): EntryFeedItem {
  return {
    id,
    feedId: id,
    title: `Title ${id}`,
    link: itemUrl(String(id)),
    openingMarkdown: null,
    firstSeenAt: hoursAgo(1),
    chronologyAt: hoursAgo(1),
    ...fields,
  }
}

const idsOf = (entries: readonly Entry[]) =>
  entries.map(({ leader, copies }) => [leader.id, ...copies.map(({ id }) => id)]).sort(([a = 0], [b = 0]) => a - b)

function orders<T>(items: readonly T[]): T[][] {
  if (items.length < 2) return [[...items]]
  return items.flatMap((first, index) => orders(items.toSpliced(index, 1)).map((rest) => [first, ...rest]))
}

describe('Feed Items that are copies', () => {
  it('form one entry when they share a link', () => {
    expect(
      idsOf(
        entriesOf([item(1, { link: 'https://a.example/x' }), item(2, { link: 'https://a.example/x' }), item(3)], NOW),
      ),
    ).toEqual([[1, 2], [3]])
  })

  it('form one entry when they share a title and the opening of their Feed Content', () => {
    const shared = { title: 'River notes', openingMarkdown: `${LONG_TEXT} one` }
    const formatted = { title: 'River notes', openingMarkdown: `**The survey** ${LONG_TEXT.slice(11)} another ending` }
    expect(idsOf(entriesOf([item(1, shared), item(2, formatted)], NOW))).toEqual([[1, 2]])
  })

  it.each([
    [
      'their titles differ',
      { title: 'River notes', openingMarkdown: LONG_TEXT },
      { title: 'Other', openingMarkdown: LONG_TEXT },
    ],
    [
      'their openings differ',
      { title: 'River notes', openingMarkdown: LONG_TEXT },
      { title: 'River notes', openingMarkdown: `Else ${LONG_TEXT}` },
    ],
    [
      'the opening is under 40 characters',
      { title: 'River notes', openingMarkdown: 'x'.repeat(39) },
      { title: 'River notes', openingMarkdown: 'x'.repeat(39) },
    ],
    ['neither has a title', { title: null, openingMarkdown: LONG_TEXT }, { title: null, openingMarkdown: LONG_TEXT }],
    ['neither has a link', { link: null }, { link: null }],
  ])('stay apart when %s', (_, first, second) => {
    expect(idsOf(entriesOf([item(1, first), item(2, second)], NOW))).toEqual([[1], [2]])
  })

  it('merge on an opening of exactly 40 characters', () => {
    const opening = { title: 'River notes', openingMarkdown: 'x'.repeat(40) }
    expect(idsOf(entriesOf([item(1, opening), item(2, opening)], NOW))).toEqual([[1, 2]])
  })

  it('merge through one another, led by the one seen first, in any row order', () => {
    const rows = [
      item(1, { link: 'https://a.example/x', firstSeenAt: hoursAgo(2) }),
      item(2, { link: 'https://a.example/x', title: 'River notes', openingMarkdown: LONG_TEXT }),
      item(3, {
        title: 'River notes',
        openingMarkdown: LONG_TEXT,
        link: 'https://b.example/y',
        firstSeenAt: hoursAgo(5),
      }),
      item(4, { link: 'https://b.example/y', firstSeenAt: hoursAgo(2) }),
      item(5, { chronologyAt: hoursAgo(3) }),
    ]
    const expected = [
      { leader: rows[2], copies: [rows[0], rows[3], rows[1]] },
      { leader: rows[4], copies: [] },
    ]
    for (const order of orders(rows)) expect(entriesOf(order, NOW)).toEqual(expected)
  })

  it('are led by the lower ID when they were first seen together', () => {
    const link = 'https://a.example/x'
    expect(entriesOf([item(7, { link }), item(3, { link })], NOW)[0]?.leader.id).toBe(3)
  })
})

describe('a link one Feed uses for several posts', () => {
  const link = 'https://a.example/'

  it('merges nothing, for that Feed or any other', () => {
    const rows = [
      item(1, { feedId: 1, link }),
      item(2, { feedId: 1, link }),
      item(3, { feedId: 2, link }),
      item(4, { feedId: 3, link }),
    ]
    expect(idsOf(entriesOf(rows, NOW))).toEqual([[1], [2], [3], [4]])
  })

  it('is recognized by a Feed Item that has left the window', () => {
    const rows = [
      item(1, { feedId: 1, link, chronologyAt: hoursAgo(60) }),
      item(2, { feedId: 1, link }),
      item(3, { feedId: 2, link }),
    ]
    expect(idsOf(entriesOf(rows, NOW))).toEqual([[2], [3]])
  })

  it('is recognized when the posts have no titles', () => {
    const rows = [item(1, { feedId: 1, link, title: null }), item(2, { feedId: 1, link, title: null })]
    expect(idsOf(entriesOf(rows, NOW))).toEqual([[1], [2]])
  })

  it('still identifies a post that the Feed published twice under one title', () => {
    const rows = [
      item(1, { feedId: 1, link, title: 'Same' }),
      item(2, { feedId: 1, link, title: 'Same' }),
      item(3, { feedId: 2, link }),
    ]
    expect(idsOf(entriesOf(rows, NOW))).toEqual([[1, 2, 3]])
  })
})

describe('the window', () => {
  it('holds an entry until its last copy is more than 36 hours old, still led by the first', () => {
    const link = 'https://a.example/x'
    const first = item(1, { link, chronologyAt: hoursAgo(60), firstSeenAt: hoursAgo(60) })
    const copy = item(2, { link, chronologyAt: hoursAgo(36) })

    expect(idsOf(entriesOf([first, copy], NOW))).toEqual([[1, 2]])
    expect(entriesOf([first, copy], new Date(NOW.getTime() + 1))).toEqual([])
  })

  it('lists entries newest first', () => {
    const rows = [
      item(1, { chronologyAt: hoursAgo(3) }),
      item(2, { chronologyAt: hoursAgo(1) }),
      item(3, { chronologyAt: hoursAgo(3) }),
    ]
    expect(entriesOf(rows, NOW).map(({ leader }) => leader.id)).toEqual([2, 3, 1])
  })

  it('is read from subscribed Feeds, looking back 72 hours for the first copy', async () => {
    const { service, user, subscribe } = await startStories()
    await subscribe('first', [
      { guid: 'old', title: 'Older copy', link: itemUrl('shared'), hoursAgo: 71 },
      { guid: 'ancient', title: 'Too old', link: itemUrl('ancient'), hoursAgo: 73 },
    ])
    await subscribe('second', [
      { guid: 'new', title: 'Newer copy', link: itemUrl('shared') },
      { guid: 'late', title: 'Late copy', link: itemUrl('ancient') },
    ])
    await subscribe('third', [{ guid: 'gone', title: 'Unsubscribed', link: itemUrl('gone') }])
    const feeds = (await (await user.get('/api/feeds')).json()) as {
      subscriptions: { feedId: number; title: string }[]
    }
    const third = feeds.subscriptions.find(({ title }) => title === 'third')
    expect((await user.delete(`/api/feeds/${third?.feedId}`)).status).toBe(204)

    const titles = readEntries(service.database, service.clock.now()).map(({ leader, copies }) => [
      leader.title,
      ...copies.map(({ title }) => title),
    ])
    expect(titles).toEqual([['Late copy'], ['Older copy', 'Newer copy']])
  })
})
