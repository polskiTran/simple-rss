import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/client/app.js'
import type { Stories } from '../../src/shared/api.js'
import { cadenceWindow } from './cadence-window.js'
import { chooseInCell, openCell } from './cell.js'
import {
  type Arranged,
  arranged,
  day,
  digest,
  digestGroup,
  digestItem,
  feedDetail,
  feedItemRow,
  feedItems,
  library,
  libraryItem,
  readerItem,
  searchResult,
  storyEntry,
  subscription,
} from './fixtures.js'
import { type StubbedApi, stubApi } from './stub-api.js'

const FEEDS = [
  { feedId: 1, title: 'Field Notes' },
  { feedId: 2, title: 'Harbour Post' },
  { feedId: 3, title: 'Wire', cadence: Array.from({ length: 30 }, () => 5) },
]

const entry = (feedItemId: number, title: string, feedId = 1, gist: string | null = null) =>
  storyEntry({
    feedItemId,
    title,
    feedId,
    feedTitle: FEEDS.find((feed) => feed.feedId === feedId)?.title ?? '',
    link: null,
    gist,
  })

const story = (storyId: number, publishers: number, entries: Arranged['notYetSorted'], sentence: string | null) => ({
  storyId,
  sentence,
  publishers: Array.from({ length: publishers }, (_, at) => `publisher-${at}.example`),
  entries,
})

const STORIES = arranged({
  notYetSorted: [entry(1, 'Not placed', 1, 'Asks where it goes.')],
  topics: [
    {
      topicId: 7,
      name: 'Rivers',
      briefing: [],
      stories: [
        story(
          1,
          2,
          [entry(2, 'Flood in the valley', 1, 'Counts the rain.'), entry(3, 'Valley floods', 3, 'Names the road.')],
          'Two papers report the flood.',
        ),
        story(2, 1, [entry(4, 'Weir, part one', 1, 'Begins at the weir.')], null),
        story(
          3,
          1,
          [
            entry(5, 'Bridge plan', 2, 'Draws the bridge.'),
            entry(6, 'Bridge plan again', 2, 'Draws it larger.'),
            entry(7, 'Bridge plan, corrected', 2),
          ],
          null,
        ),
      ],
    },
    {
      topicId: 9,
      name: 'Ships',
      briefing: [],
      stories: [story(4, 2, [entry(8, 'Ferry sold', 1, 'Reports a sale.'), entry(9, 'Ferry bought', 2)], null)],
    },
  ],
})

const IN_ORDER = [
  'Not placed',
  'Flood in the valley',
  'Valley floods',
  'Weir, part one',
  'Bridge plan',
  'Bridge plan again',
  'Bridge plan, corrected',
  'Ferry sold',
  'Ferry bought',
]

const DIGEST = digest({
  groups: [digestGroup({ items: [digestItem({ feedItemId: 2, title: 'Flood in the valley' })] })],
})

function serving(stories: Stories = STORIES): StubbedApi {
  const api = stubApi()
    .on('GET /api/feeds', { body: { subscriptions: FEEDS.map((feed) => subscription(feed)) } })
    .on('GET /api/stories', { body: stories })
    .on('GET /api/digest', { body: DIGEST })
    .on('GET /api/digest?through=2026-08-08', { body: DIGEST })
    .on('GET /api/digest?from=2026-08-08', { body: DIGEST })
    .on('GET /api/digest/days', { body: { today: '2026-08-08', days: cadenceWindow(), subscriptions: 3 } })
    .on('GET /api/feeds/1', { body: feedDetail() })
    .on('GET /api/feeds/1/items', {
      body: feedItems({ items: [feedItemRow({ feedItemId: 2, title: 'Flood in the valley' })] }),
    })
  for (const [at, title] of IN_ORDER.entries()) {
    const feedItemId = at + 1
    api
      .on(`GET /api/items/${feedItemId}`, {
        body: readerItem({
          feedItemId,
          title,
          link: null,
          nextInDigest: { feedItemId: 99, title: 'Next in the Digest', feedTitle: 'Field Notes', displayTime: '01:00' },
        }),
      })
      .on(`PUT /api/library/${feedItemId}`, {
        body: { feedItemId, saved: true, savedAt: '2026-08-08T09:05:00.000Z' },
      })
  }
  return api
}

function open(path = '/digest') {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

const asked = (api: StubbedApi, path: string) => api.requests.filter((request) => request.path.startsWith(path)).length
const main = () => screen.getByRole('main')
const titles = () =>
  within(main())
    .getAllByRole('link')
    .filter((link) => link.getAttribute('href')?.startsWith('/reader/'))
    .map((link) => link.textContent)
const rowOf = (title: string) => {
  const row = screen.getByRole('link', { name: title }).closest('.x-row')
  if (!(row instanceof HTMLElement)) throw new Error(`${title} is in no row`)
  return row
}
const gistOf = (title: string) => /Gist: (.*?\.)/.exec(rowOf(title).textContent)?.[1]
const arrangement = () => screen.findByRole('heading', { level: 2, name: 'Rivers' })
const reading = (title: string) => screen.findByRole('heading', { level: 1, name: title })

beforeEach(() => localStorage.setItem('digest-layout', 'stories'))
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.removeItem('digest-layout')
})

describe('the arrangement', () => {
  it('shows every entry exactly once, in the order of the answer', async () => {
    serving()
    open()
    await arrangement()

    expect(titles()).toEqual(IN_ORDER)
  })

  it('heads each group with its name and what it holds, one Feed Item and one Feed in the singular', async () => {
    serving()
    open()
    await arrangement()

    const heads = [...main().querySelectorAll('section > :first-child')].map((head) => head.textContent)
    expect(heads).toEqual([
      'Not yet sorted1 Feed Item from 1 Feed',
      'Rivers6 Feed Items from 3 Feeds',
      'Ships2 Feed Items from 2 Feeds',
    ])
    expect(screen.getByText(/^9 Feed Items from 3 Feeds, sorted at 16:50\./).textContent).toBe(
      '9 Feed Items from 3 Feeds, sorted at 16:50. Italic lines are written by gemini-helium; titles are the publishers’ own.',
    )
  })

  it('lists its Topics in the action cell, each with its count', async () => {
    serving()
    open()
    await arrangement()
    expect(screen.queryByRole('navigation', { name: 'Topics' })).toBeNull()

    const cell = within(await openCell(userEvent.setup(), 'Digest'))
    expect(cell.getByRole('region', { name: 'Digest, Topics' }).textContent).toContain('Last 36 hours')
    const topics = within(cell.getByRole('navigation', { name: 'Topics' }))
    expect(topics.getAllByRole('button').map((name) => name.textContent)).toEqual([
      'Not yet sorted1',
      'Rivers6',
      'Ships2',
    ])
  })

  it('closes the cell and moves to the Topic chosen in it', async () => {
    const intoView = vi.fn<Element['scrollIntoView']>()
    vi.stubGlobal('scrollBy', vi.fn())
    Element.prototype.scrollIntoView = intoView
    serving()
    open()
    await arrangement()
    const user = userEvent.setup()

    const cell = await openCell(user, 'Digest')
    await user.click(within(cell).getByRole('button', { name: /^Ships/ }))

    const chosen = screen.getByRole('region', { name: 'Ships' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Digest options' })).toBeNull())
    expect(intoView.mock.contexts).toContain(chosen)
    expect(document.activeElement).toBe(chosen)
  })

  it('says in its legend which lines a model wrote, and when they were sorted', async () => {
    serving()
    open()
    await arrangement()

    expect(main().querySelector('.x-legend')?.textContent).toBe(
      'TopicTitle, with a line by gemini-helium, sorted at 16:50',
    )
  })

  it('names the day on every row of a Story from before today', async () => {
    const at = (feedItemId: number, title: string, date: string, displayTime: string) =>
      storyEntry({ feedItemId, title, date: day(date), displayTime })
    const entries = [
      at(1, 'One', '2026-08-07', '18:56'),
      at(2, 'Two', '2026-08-07', '20:10'),
      at(3, 'Three', '2026-08-08', '00:20'),
    ]
    serving(
      arranged({
        topics: [{ topicId: 1, name: 'Rivers', briefing: [], stories: [story(1, 2, entries, 'Both report.')] }],
      }),
    )
    open()
    await arrangement()

    const times = ['One', 'Two', 'Three'].map((title) => rowOf(title).querySelector('.x-time')?.textContent)
    expect(times).toEqual(['Yesterday 18:56', 'Yesterday 20:10', '00:20'])
  })

  it('gives a Story of several publishers one sentence and no Gists', async () => {
    serving()
    open()
    await arrangement()

    const sentence = screen.getByRole('heading', { level: 3, name: 'Two papers report the flood.' })
    expect(sentence.parentElement?.textContent).toContain('2 publishers, 2 Feed Items')
    expect(gistOf('Flood in the valley')).toBeUndefined()
    expect(gistOf('Valley floods')).toBeUndefined()
  })

  it('keeps a Story of several publishers together when its sentence is missing', async () => {
    serving()
    open()
    await arrangement()

    const head = screen.getByRole('heading', { level: 3, name: '2 publishers, 2 Feed Items' })
    expect(head.parentElement?.contains(rowOf('Ferry sold'))).toBe(true)
    expect(head.parentElement?.contains(rowOf('Ferry bought'))).toBe(true)
    expect(gistOf('Ferry sold')).toBeUndefined()
  })

  it('gives every row of a Story from one publisher its own Gist, and says nothing of a missing one', async () => {
    serving()
    open()
    await arrangement()

    expect(gistOf('Not placed')).toBe('Asks where it goes.')
    expect(gistOf('Weir, part one')).toBe('Begins at the weir.')
    expect(gistOf('Bridge plan')).toBe('Draws the bridge.')
    expect(gistOf('Bridge plan again')).toBe('Draws it larger.')
    expect(rowOf('Bridge plan, corrected').textContent).toBe('Bridge plan, corrected Harbour Post, 07:15Save')
    expect(within(main()).getAllByRole('heading', { level: 3 })).toHaveLength(2)
  })

  it('names the other Feeds that carry an entry, and the day of one from before today', async () => {
    serving(
      arranged({
        notYetSorted: [
          storyEntry({
            title: 'Carried widely',
            date: day('2026-08-07'),
            displayTime: '18:56',
            alsoIn: [
              { feedId: 2, feedTitle: 'Harbour Post' },
              { feedId: 3, feedTitle: 'Wire' },
            ],
          }),
        ],
      }),
    )
    open()

    await screen.findByRole('link', { name: 'Carried widely' })
    expect(rowOf('Carried widely').textContent).toBe(
      'Carried widely Field Notes, also in Harbour Post and Wire, Yesterday 18:56Save',
    )
  })

  it('shows markup from a model as the characters it is made of', async () => {
    const markup = '<b>bold</b> **stars** [link](https://model.example)'
    serving(
      arranged({
        topics: [
          {
            topicId: 1,
            name: `Topic ${markup}`,
            briefing: [],
            stories: [
              story(1, 2, [entry(1, 'One'), entry(2, 'Two', 2)], `Sentence ${markup}`),
              story(2, 1, [entry(3, 'Three', 1, `Gist ${markup}`)], null),
            ],
          },
        ],
      }),
    )
    open()

    expect(await screen.findByRole('heading', { level: 2, name: `Topic ${markup}` })).toBeDefined()
    expect(screen.getByRole('heading', { level: 3, name: `Sentence ${markup}` })).toBeDefined()
    expect(rowOf('Three').textContent).toContain(`Gist: Gist ${markup}`)
    expect(main().querySelector('b, strong, em, a[href*="model.example"]')).toBeNull()
  })
})

describe('what Stories says of itself', () => {
  it.each([
    ['key-refused', 'OpenRouter refused the key. Check it in Settings.', 'Settings'],
    ['out-of-credits', 'Your OpenRouter credits are used up. Stories resume once you add more.', undefined],
    [
      'model-unavailable',
      'OpenRouter can’t offer this model right now. Pick another in Settings, or wait.',
      'Settings',
    ],
    ['no-answer', 'OpenRouter didn’t answer the last sorting. It tries again in an hour.', undefined],
    ['unusable-answer', 'The last sorting couldn’t be read. Stories try again in 6 hours.', undefined],
  ] as const)('says one line of %s above the arrangement, which stays', async (failure, words, link) => {
    serving({ ...STORIES, failure })
    open()
    await arrangement()

    const line = within(main()).getByText((_, element) => element?.tagName === 'P' && element.textContent === words)
    expect(line.compareDocumentPosition(screen.getByRole('heading', { level: 2, name: 'Rivers' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(within(line).queryByRole('link')?.textContent).toBe(link)
    if (link) expect(within(line).getByRole('link').getAttribute('href')).toBe('/settings/stories')
    expect(titles()).toEqual(IN_ORDER)
  })

  it('says nothing of a failure when there is none', async () => {
    serving()
    open()
    await arrangement()

    expect(main().textContent).not.toContain('OpenRouter')
  })

  it('asks for a key and a model without one', async () => {
    serving({ kind: 'unconfigured' })
    open()

    const settings = await within(main()).findByRole('link', { name: 'Settings' })
    expect(settings.closest('.x-lands')?.textContent).toContain(
      'Stories need an OpenRouter key and a model. Add them in Settings.',
    )
    await userEvent.setup().click(settings)
    expect(window.location.pathname).toBe('/settings/stories')
  })

  it('leads to Add a Feed before any Subscription, as the other Layouts do', async () => {
    serving(arranged()).on('GET /api/feeds', { body: { subscriptions: [] } })
    open()

    expect(await screen.findByText(/No Feeds yet\./)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Add a Feed' }).getAttribute('href')).toBe('/feeds')
  })

  it('says so when the window is empty', async () => {
    serving(arranged())
    open()

    expect(await screen.findByText('Nothing in the last 36 hours.')).toBeDefined()
  })

  it('keeps every entry under Not yet sorted before the first sorting', async () => {
    serving(arranged({ sortedAt: null, notYetSorted: [entry(1, 'Not placed'), entry(2, 'Flood in the valley', 2)] }))
    open()

    expect(await screen.findByRole('heading', { level: 2, name: 'Not yet sorted' })).toBeDefined()
    expect(within(main()).getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(titles()).toEqual(['Not placed', 'Flood in the valley'])
    expect(main().textContent).toContain('2 Feed Items from 2 Feeds. Italic')
  })

  it('offers Retry when the arrangement does not load, and shows it once it does', async () => {
    const api = serving().on('GET /api/stories', {
      status: 503,
      body: { error: { code: 'unavailable', message: 'Unavailable' } },
    })
    open()

    expect(await screen.findByText(/Stories didn’t load\./)).toBeDefined()
    api.on('GET /api/stories', { body: STORIES })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
    expect(await arrangement()).toBeDefined()
  })
})

describe('the Layout', () => {
  it.each(['index', 'columns'])('asks for no Stories in %s', async (layout) => {
    localStorage.setItem('digest-layout', layout)
    const api = serving()
    open()

    await screen.findByRole('link', { name: 'Flood in the valley' })
    expect(asked(api, '/api/stories')).toBe(0)
  })

  it('asks for neither the Digest nor its calendar in Stories, and offers no choice but the Layout', async () => {
    const api = serving()
    open()
    await arrangement()

    const cell = await openCell(userEvent.setup(), 'Digest')
    expect(within(cell).getAllByRole('group')).toHaveLength(1)
    expect(within(cell).getByRole('group', { name: 'Layout' })).toBeDefined()
    expect(asked(api, '/api/digest')).toBe(0)
  })

  it('switches to Stories and back in place', async () => {
    localStorage.setItem('digest-layout', 'index')
    serving()
    open()
    const user = userEvent.setup()
    await screen.findByRole('heading', { level: 2, name: 'Today' })

    await chooseInCell(user, 'Digest', 'Stories')
    expect(await arrangement()).toBeDefined()
    expect(screen.queryByRole('heading', { level: 2, name: 'Today' })).toBeNull()

    await chooseInCell(user, 'Digest', 'Index')
    expect(await screen.findByRole('heading', { level: 2, name: 'Today' })).toBeDefined()
    expect(screen.queryByRole('heading', { level: 2, name: 'Rivers' })).toBeNull()
  })
})

describe('the Reader opened from Stories', () => {
  it('walks every entry in the order on screen, across Topics and Firehose Feeds, and ends at the last', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Not placed' }))
    await reading('Not placed')

    for (const title of IN_ORDER.slice(1)) {
      await waitFor(() => expect(main().textContent).toContain(`Next${title}`))
      await user.keyboard('j')
      await reading(title)
    }
    expect(screen.queryByText('Next')).toBeNull()
    expect(screen.queryByText('Next in the Digest')).toBeNull()
    await user.keyboard('j')
    expect(window.location.pathname).toBe('/reader/9')

    for (const title of IN_ORDER.slice(0, -1).toReversed()) {
      await user.keyboard('k')
      await reading(title)
    }
    expect(asked(api, '/api/digest')).toBe(0)
  })

  it('steps through the next bar', async () => {
    serving()
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Valley floods' }))
    await reading('Valley floods')

    await user.click(await screen.findByRole('link', { name: /Weir, part one/ }))
    expect(await reading('Weir, part one')).toBeDefined()
  })

  it.each([
    ['Index', '/digest', 'index'],
    ['Columns', '/digest', 'columns'],
    ['a Feed', '/feeds/1', 'stories'],
    ['the Library', '/saved', 'stories'],
    ['Search', '/search?q=flood', 'stories'],
    ['its address', '/reader/2', 'stories'],
  ])('keeps the order of the Digest when opened from %s', async (_, path, layout) => {
    localStorage.setItem('digest-layout', layout)
    const api = serving()
      .on('GET /api/library', {
        body: library({ items: [libraryItem({ feedItemId: 2, title: 'Flood in the valley' })] }),
      })
      .on('GET /api/search?q=flood', {
        body: {
          scope: 'everywhere',
          today: '2026-08-08',
          subscriptions: [],
          results: [searchResult({ feedItemId: 2, title: { text: 'Flood in the valley', matches: [] } })],
        },
      })
    open(path)
    if (!path.startsWith('/reader')) {
      await userEvent.setup().click(await screen.findByRole('link', { name: 'Flood in the valley' }))
    }

    await reading('Flood in the valley')
    expect(await screen.findByRole('link', { name: /Next in the Digest/ })).toBeDefined()
    expect(asked(api, '/api/digest?from=2026-08-08')).toBe(1)
  })

  it('keeps the order of the Digest from a Feed opened from Stories, whose arrangement is still held', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await arrangement()
    await user.click(within(rowOf('Weir, part one')).getByRole('link', { name: 'Field Notes' }))
    await screen.findByRole('heading', { level: 1, name: 'Field Notes' })
    await user.click(await screen.findByRole('link', { name: 'Flood in the valley' }))
    await reading('Flood in the valley')

    expect(await screen.findByRole('link', { name: /Next in the Digest/ })).toBeDefined()
    expect(asked(api, '/api/stories')).toBe(1)
  })

  it('takes the order of the Digest once the page is reloaded', async () => {
    const api = serving()
    const first = open()
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Flood in the valley' }))
    await reading('Flood in the valley')
    expect(asked(api, '/api/digest')).toBe(0)

    first.unmount()
    render(<App />)
    await reading('Flood in the valley')
    expect(await screen.findByRole('link', { name: /Next in the Digest/ })).toBeDefined()
  })
})

describe('the held arrangement', () => {
  const changedMeanwhile = (api: StubbedApi) =>
    api.on('GET /api/stories', {
      body: arranged({
        topics: [{ topicId: 11, name: 'Resorted', briefing: [], stories: [story(9, 1, [entry(1, 'Moved')], null)] }],
      }),
    })

  it.each([
    [
      'the Back link',
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole('link', { name: 'Back' }))
      },
    ],
    [
      'Escape',
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.keyboard('{Escape}')
      },
    ],
    [
      'the browser',
      async () => {
        act(() => window.history.back())
      },
    ],
  ])('is there again after the Reader is left by %s, without loading it anew', async (_, leave) => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Weir, part one' }))
    await reading('Weir, part one')
    changedMeanwhile(api)

    await leave(user)

    expect(await arrangement()).toBeDefined()
    expect(titles()).toEqual(IN_ORDER)
    expect(asked(api, '/api/stories')).toBe(1)
  })

  it('is there again after a Feed opened from it, with the save made there', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await arrangement()
    await user.click(within(rowOf('Flood in the valley')).getByRole('link', { name: 'Field Notes' }))
    await user.click(await screen.findByRole('button', { name: 'Save Flood in the valley' }))
    await screen.findByRole('button', { name: 'Saved Flood in the valley' })
    await user.click(screen.getByRole('link', { name: 'Back' }))

    await arrangement()
    expect(screen.getByRole('button', { name: 'Saved Flood in the valley' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Save Valley floods' })).toBeDefined()
    expect(asked(api, '/api/stories')).toBe(1)
  })

  it('shows a save made in the Reader, in a Topic and under Not yet sorted', async () => {
    serving()
    open()
    const user = userEvent.setup()
    for (const title of ['Not placed', 'Weir, part one']) {
      await user.click(await screen.findByRole('link', { name: title }))
      await reading(title)
      const cell = await openCell(user, 'Reader View')
      await user.click(await within(cell).findByRole('button', { name: 'Save' }))
      await within(cell).findByRole('button', { name: 'Saved' })
      await user.keyboard('{Escape}')
      if (window.location.pathname !== '/digest') await user.keyboard('{Escape}')
      expect(await screen.findByRole('button', { name: `Saved ${title}` })).toBeDefined()
    }
  })

  it('keeps a save made on its own row', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Save Bridge plan again' }))

    expect(await screen.findByRole('button', { name: 'Saved Bridge plan again' })).toBeDefined()
    expect(api.requestsTo('PUT /api/library/6')).toHaveLength(1)
    await user.click(screen.getByRole('link', { name: 'Bridge plan again' }))
    await reading('Bridge plan again')
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Saved Bridge plan again' })).toBeDefined()
  })

  it('loads anew once a Feed is unsubscribed', async () => {
    const api = serving().on('DELETE /api/feeds/1', { status: 200, body: undefined })
    open()
    const user = userEvent.setup()
    await arrangement()
    await user.click(within(rowOf('Weir, part one')).getByRole('link', { name: 'Field Notes' }))
    const cell = await openCell(user, 'Feed')
    await user.click(within(cell).getByRole('button', { name: 'Unsubscribe' }))
    await user.click(await screen.findByRole('button', { name: 'Unsubscribe from Field Notes' }))
    await waitFor(() => expect(window.location.pathname).toBe('/feeds'))
    changedMeanwhile(api)

    act(() => window.history.go(-2))

    expect(await screen.findByRole('heading', { level: 2, name: 'Resorted' })).toBeDefined()
  })

  it('loads anew once a Feed is renamed', async () => {
    const api = serving().on('PUT /api/feeds/1/details', {
      body: { customTitle: 'Morning Notes', customDescription: null, title: 'Morning Notes', description: null },
    })
    open()
    const user = userEvent.setup()
    await arrangement()
    await user.click(within(rowOf('Weir, part one')).getByRole('link', { name: 'Field Notes' }))
    const cell = await openCell(user, 'Feed')
    await user.click(within(cell).getByRole('button', { name: 'Edit' }))
    const name = await screen.findByRole('textbox', { name: 'Name' })
    await user.clear(name)
    await user.type(name, 'Morning Notes')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByRole('heading', { level: 1, name: 'Morning Notes' })
    changedMeanwhile(api)

    await user.click(screen.getByRole('link', { name: 'Back' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Resorted' })).toBeDefined()
  })

  it('loads anew when the Digest is chosen in the top bar from another screen', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await arrangement()
    const bar = within(screen.getByRole('navigation', { name: 'Places' }))
    await user.click(bar.getByRole('link', { name: 'Library' }))
    changedMeanwhile(api)
    await user.click(bar.getByRole('link', { name: 'Digest' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Resorted' })).toBeDefined()
    expect(asked(api, '/api/stories')).toBe(2)
  })

  it('loads anew when the page is reloaded', async () => {
    const api = serving()
    const first = open()
    await arrangement()
    changedMeanwhile(api)

    first.unmount()
    render(<App />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Resorted' })).toBeDefined()
  })
})
