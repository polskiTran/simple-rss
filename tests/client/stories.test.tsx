import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stories } from '../../src/shared/api.js'
import { App } from '../../src/client/app.js'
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

const entry = (feedItemId: number, title: string, feedId = 1, firstSeenAt?: string) =>
  storyEntry({
    feedItemId,
    title,
    feedId,
    feedTitle: FEEDS.find((feed) => feed.feedId === feedId)?.title ?? '',
    link: null,
    ...(firstSeenAt ? { firstSeenAt } : {}),
  })

const story = (storyId: number, publishers: number, entries: Arranged['notYetSorted'], sentence: string | null) => ({
  storyId,
  sentence,
  publishers: Array.from({ length: publishers }, (_, at) => `publisher-${at}.example`),
  entries,
})

const E1 = entry(1, 'Not placed', 1, '2026-08-08T10:00:00.000Z')
const E2 = entry(2, 'Flood in the valley', 1, '2026-08-08T09:00:00.000Z')
const E3 = entry(3, 'Valley floods', 3, '2026-08-08T08:50:00.000Z')
const E4 = entry(4, 'Weir, part one', 1, '2026-08-08T08:40:00.000Z')
const E5 = entry(5, 'Bridge plan', 2, '2026-08-08T08:30:00.000Z')
const E6 = entry(6, 'Bridge plan again', 2, '2026-08-08T08:20:00.000Z')
const E7 = entry(7, 'Bridge plan, corrected', 2, '2026-08-08T08:10:00.000Z')
const E8 = entry(8, 'Ferry sold', 1, '2026-08-08T08:00:00.000Z')
const E9 = entry(9, 'Ferry wire update', 3, '2026-08-08T07:50:00.000Z')

const STORIES = arranged({
  overview: 'Valley water coverage led the day alongside bridge plans and ferry news.',
  developing: [
    {
      developingId: 1,
      sentence: 'Two papers report the flood.',
      entries: [E2, E3],
    },
  ],
  standouts: [{ entry: E4, note: 'Begins at the weir.' }],
  notYetSorted: [E1],
  topics: [
    {
      topicId: 7,
      name: 'Rivers',
      briefing: [
        { kind: 'text', text: 'Heavy rain flooded the valley ' },
        { kind: 'citation', feedItemId: 2, feedTitle: 'Field Notes' },
        { kind: 'text', text: ' ' },
        { kind: 'citation', feedItemId: 3, feedTitle: 'Wire' },
        { kind: 'text', text: ' while bridge plans were revised ' },
        { kind: 'citation', feedItemId: 5, feedTitle: 'Harbour Post' },
        { kind: 'text', text: '.' },
      ],
      stories: [
        story(1, 2, [E2, E3], 'Two papers report the flood.'),
        story(2, 1, [E4], null),
        story(3, 1, [E5, E6, E7], null),
      ],
    },
    {
      topicId: 9,
      name: 'Ships',
      briefing: [
        { kind: 'text', text: 'A local ferry changed hands ' },
        { kind: 'citation', feedItemId: 8, feedTitle: 'Field Notes' },
        { kind: 'text', text: '.' },
      ],
      stories: [story(4, 2, [E8, E9], null)],
    },
  ],
})

const FRONT_PAGE_ORDER = [
  'Not placed',
  'Flood in the valley',
  'Valley floods',
  'Weir, part one',
  'Bridge plan',
  'Bridge plan again',
  'Bridge plan, corrected',
  'Ferry sold',
  'Ferry wire update',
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
  for (const [at, title] of FRONT_PAGE_ORDER.entries()) {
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
    .filter((link) => link.getAttribute('href')?.startsWith('/reader/') && !link.classList.contains('x-cite'))
    .map((link) => link.textContent)
const rowOf = (title: string) => {
  const row = screen.getByRole('link', { name: title }).closest('.x-row')
  if (!(row instanceof HTMLElement)) throw new Error(`${title} is in no row`)
  return row
}
const frontPageReady = () => screen.findByRole('heading', { level: 2, name: 'Developing' })
const reading = (title: string) => screen.findByRole('heading', { level: 1, name: title })

beforeEach(() => {
  localStorage.setItem('digest-layout', 'stories')
  localStorage.removeItem('stories-view')
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.removeItem('digest-layout')
  localStorage.removeItem('stories-view')
})

describe('Front page (default Stories view)', () => {
  it('shows Overview, inline Front page / Topics switch, Developing, Standouts, and Also in your feeds with firehose folded', async () => {
    serving()
    open()
    await frontPageReady()

    expect(screen.getByRole('heading', { level: 2, name: 'Overview' })).toBeDefined()
    expect(screen.getByText('Valley water coverage led the day alongside bridge plans and ferry news.')).toBeDefined()
    expect(screen.getByRole('tab', { name: 'Front page' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Topics' }).getAttribute('aria-selected')).toBe('false')

    const heads = [...main().querySelectorAll('section > :first-child')].map((head) => head.textContent)
    expect(heads).toEqual([
      'Overview9 items from 3 feedsSorted at 16:50',
      'Not yet sorted1 item from 1 feed',
      'Developing1 story',
      'Standouts1 pick',
      'Also in feeds5 items from 3 feeds',
    ])

    expect(titles()).toEqual(FRONT_PAGE_ORDER.slice(0, -1))
    expect(screen.getByRole('button', { name: 'Show 1 item from Wire' })).toBeDefined()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Show 1 item from Wire' }))
    expect(titles()).toEqual(FRONT_PAGE_ORDER)
  })

  it('shows a 1-line Note only on Standouts, and bare titles in Developing and Also in your feeds', async () => {
    serving()
    open()
    await frontPageReady()

    expect(rowOf('Weir, part one').textContent).toContain('Note: Begins at the weir.')
    expect(rowOf('Flood in the valley').textContent).not.toContain('Note:')
    expect(rowOf('Flood in the valley').textContent).not.toContain('Gist:')
    expect(rowOf('Bridge plan').textContent).not.toContain('Note:')
    expect(rowOf('Bridge plan').textContent).not.toContain('Gist:')
    expect(screen.getByRole('heading', { level: 3, name: 'Two papers report the flood.' })).toBeDefined()
  })

  it('folds feeds with 5 or more remaining items in Also in your feeds even when not a firehose', async () => {
    const bulk = Array.from({ length: 5 }, (_, index) =>
      entry(20 + index, `Harbour dispatch ${index + 1}`, 2, `2026-08-08T0${index}:00:00.000Z`),
    )
    serving(
      arranged({
        overview: 'Quiet day.',
        topics: [{ topicId: 1, name: 'Local', briefing: [], stories: [story(1, 1, [E4, ...bulk], null)] }],
      }),
    )
    open()

    await screen.findByRole('heading', { level: 2, name: 'Also in feeds' })
    expect(titles()).toEqual(['Weir, part one'])
    const fold = screen.getByRole('button', { name: 'Show 5 items from Harbour Post' })
    await userEvent.setup().click(fold)
    expect(screen.getByRole('link', { name: 'Harbour dispatch 1' })).toBeDefined()
  })

  it('caps large Developing clusters at 3 entries until expanded', async () => {
    const six = Array.from({ length: 6 }, (_, index) => entry(30 + index, `Cluster item ${index + 1}`, (index % 3) + 1))
    serving(
      arranged({
        overview: 'Big story.',
        developing: [{ developingId: 1, sentence: 'Six posts covered one event.', entries: six }],
        topics: [{ topicId: 1, name: 'News', briefing: [], stories: [story(1, 3, six, null)] }],
      }),
    )
    open()
    await frontPageReady()

    expect(titles()).toHaveLength(3)
    await userEvent.setup().click(screen.getByRole('button', { name: '+3 more' }))
    expect(titles()).toHaveLength(6)
  })

  it('shows all 4 entries of a Developing cluster instead of a button that hides 1', async () => {
    const four = Array.from({ length: 4 }, (_, index) => entry(30 + index, `Cluster item ${index + 1}`, 1))
    serving(
      arranged({
        overview: 'Big story.',
        developing: [{ developingId: 1, sentence: 'Four posts covered one event.', entries: four }],
        topics: [{ topicId: 1, name: 'News', briefing: [], stories: [story(1, 1, four, null)] }],
      }),
    )
    open()
    await frontPageReady()

    expect(titles()).toHaveLength(4)
    expect(screen.queryByRole('button', { name: /more$/ })).toBeNull()
  })

  it('lists Front page sections in the action cell and jumps to the chosen section', async () => {
    const intoView = vi.fn<Element['scrollIntoView']>()
    vi.stubGlobal('scrollBy', vi.fn())
    Element.prototype.scrollIntoView = intoView
    serving()
    open()
    await frontPageReady()
    const user = userEvent.setup()

    const cell = within(await openCell(user, 'Digest'))
    expect(cell.getByRole('region', { name: 'Digest, Sections' }).textContent).toContain('Last 36 hours')
    const sections = within(cell.getByRole('navigation', { name: 'Sections' }))
    expect(sections.getAllByRole('button').map((name) => name.textContent)).toEqual([
      'Not yet sorted1',
      'Developing1',
      'Standouts1',
      'Also in feeds5',
    ])

    await user.click(sections.getByRole('button', { name: /^Standouts/ }))
    const chosen = screen.getByRole('region', { name: 'Standouts' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Digest options' })).toBeNull())
    expect(intoView.mock.contexts).toContain(chosen)
    expect(document.activeElement).toBe(chosen)
  })

  it('says in its legend what the model wrote and when it sorted', async () => {
    serving()
    open()
    await frontPageReady()

    expect(main().querySelector('.x-legend')?.textContent).toBe(
      'SectionOverview, briefings, and italics by gemini-helium',
    )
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
      'Carried widely Field Notes, also in Harbour Post and WireSave07 Aug',
    )
  })

  it('shows markup from a model as literal characters', async () => {
    const markup = '<b>bold</b> **stars** [link](https://model.example)'
    serving(
      arranged({
        overview: `Overview ${markup}`,
        developing: [{ developingId: 1, sentence: `Sentence ${markup}`, entries: [E2, E3] }],
        standouts: [{ entry: E4, note: `Note ${markup}` }],
        topics: [{ topicId: 1, name: `Topic ${markup}`, briefing: [], stories: [story(1, 2, [E2, E3, E4], null)] }],
      }),
    )
    open()

    await frontPageReady()
    expect(screen.getByText(`Overview ${markup}`)).toBeDefined()
    expect(screen.getByRole('heading', { level: 3, name: `Sentence ${markup}` })).toBeDefined()
    expect(rowOf('Weir, part one').textContent).toContain(`Note: Note ${markup}`)
    expect(main().querySelector('b, strong, em, a[href*="model.example"]')).toBeNull()
  })
})

describe('Topics view', () => {
  it('switches inline to Topics, merges adjacent citations, opens Reader from a citation, and expands bare titles on demand', async () => {
    serving()
    open()
    await frontPageReady()
    const user = userEvent.setup()

    await user.click(screen.getByRole('tab', { name: 'Topics' }))
    expect(screen.getByRole('tab', { name: 'Topics' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { level: 2, name: 'Rivers' })).toBeDefined()
    expect(screen.getByRole('heading', { level: 2, name: 'Ships' })).toBeDefined()

    const rivers = screen.getByRole('region', { name: 'Rivers' })
    expect(rivers.textContent).toContain('(\u2060Field Notes\u2060, Wire\u2060)')
    expect(within(rivers).queryByRole('link', { name: 'Flood in the valley' })).toBeNull()

    await user.click(within(rivers).getByRole('button', { name: 'Show 6 items' }))
    expect(within(rivers).getByRole('link', { name: 'Flood in the valley' })).toBeDefined()
    await user.click(within(rivers).getByRole('button', { name: 'Hide 6 items' }))
    expect(within(rivers).queryByRole('link', { name: 'Flood in the valley' })).toBeNull()

    await user.click(within(rivers).getByRole('link', { name: 'Field Notes' }))
    expect(await reading('Flood in the valley')).toBeDefined()
  })

  it('lists Topics in the action cell when in Topics view', async () => {
    localStorage.setItem('stories-view', 'topics')
    serving()
    open()
    await screen.findByRole('heading', { level: 2, name: 'Rivers' })
    const user = userEvent.setup()

    const cell = within(await openCell(user, 'Digest'))
    expect(cell.getByRole('region', { name: 'Digest, Topics' }).textContent).toContain('Last 36 hours')
    const topics = within(cell.getByRole('navigation', { name: 'Topics' }))
    expect(topics.getAllByRole('button').map((name) => name.textContent)).toEqual([
      'Not yet sorted1',
      'Rivers6',
      'Ships2',
    ])
  })
})

describe('what Stories says of itself', () => {
  const RETRY = { date: day('2026-08-08'), displayTime: '17:52' }
  const SETTINGS = '/settings/stories'
  const CREDITS = 'https://openrouter.ai/settings/credits'

  const statusLine = (words: string) =>
    within(main()).getByText((_, element) => element?.tagName === 'P' && element.textContent === words)

  it.each([
    ['key-refused', 'Key refused. Check key', SETTINGS],
    ['out-of-credits', 'Out of credits. Add credits', CREDITS],
    ['model-unavailable', 'Model unavailable. Change model', SETTINGS],
    ['no-answer', 'Sort failed. Retries after 17:52', undefined],
    ['unusable-answer', 'Sort failed. Retries after 17:52', undefined],
  ] as const)('says %s in the Overview, in place of when it was sorted', async (reason, words, href) => {
    serving({ ...STORIES, failure: { reason, retryAfter: RETRY } })
    open()
    await frontPageReady()

    const line = statusLine(words)
    const overview = screen.getByRole('region', { name: 'Overview' })
    expect(overview.contains(line)).toBe(true)
    expect(overview.textContent).not.toContain('Sorted at 16:50')
    expect(within(line).queryByRole('link')?.getAttribute('href')).toBe(href)
  })

  it('names no time once the wait has passed, and says when it falls tomorrow', async () => {
    serving({ ...STORIES, failure: { reason: 'no-answer', retryAfter: null } })
    const { unmount } = open()
    await frontPageReady()
    expect(statusLine('Sort failed.')).toBeDefined()
    unmount()

    serving({
      ...STORIES,
      failure: { reason: 'no-answer', retryAfter: { date: day('2026-08-09'), displayTime: '00:20' } },
    })
    open()
    await frontPageReady()
    expect(statusLine('Sort failed. Retries after 00:20 tomorrow')).toBeDefined()
  })

  it.each([
    ['the last sort wrote no summary', { ...STORIES, overview: null }],
    ['nothing has been sorted', arranged({ sortedAt: null, notYetSorted: [E1] })],
  ] as const)('says a failure under Not yet sorted when %s', async (_, stories) => {
    serving({ ...stories, failure: { reason: 'no-answer', retryAfter: null } })
    open()

    const place = await screen.findByRole('region', { name: 'Not yet sorted' })
    expect(place.contains(statusLine('Sort failed.'))).toBe(true)
  })

  it('says nothing of a failure when there is none', async () => {
    serving()
    open()
    await frontPageReady()

    expect(screen.getByRole('region', { name: 'Overview' }).textContent).toContain('Sorted at 16:50')
    expect(main().textContent).not.toMatch(/Key refused|Out of credits|Model unavailable|Sort failed/)
  })

  it('asks for a key and a model without one', async () => {
    serving({ kind: 'unconfigured' })
    open()

    const settings = await within(main()).findByRole('link', { name: 'Settings' })
    expect(settings.closest('.x-lands')?.textContent).toContain('Stories need an OpenRouter key. Add one in Settings.')
    await userEvent.setup().click(settings)
    expect(window.location.pathname).toBe('/settings/stories')
  })

  it('leads to Add a Feed before any Subscription, as the other Layouts do', async () => {
    serving(arranged()).on('GET /api/feeds', { body: { subscriptions: [] } })
    open()

    expect(await screen.findByText(/No feeds yet\./)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Add a feed' }).getAttribute('href')).toBe('/feeds')
  })

  it('says so when the window is empty', async () => {
    serving(arranged())
    open()

    expect(await screen.findByText('Nothing in the last 36 hours.')).toBeDefined()
  })

  it('keeps every entry under Not yet sorted before the first sorting, with no lens switcher', async () => {
    serving(arranged({ sortedAt: null, notYetSorted: [E1, E2] }))
    open()

    expect(await screen.findByRole('heading', { level: 2, name: 'Not yet sorted' })).toBeDefined()
    expect(within(main()).getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(screen.queryByRole('tablist', { name: 'Stories view' })).toBeNull()
    expect(titles()).toEqual(['Not placed', 'Flood in the valley'])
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
    expect(await frontPageReady()).toBeDefined()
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
    await frontPageReady()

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
    expect(await frontPageReady()).toBeDefined()
    expect(screen.queryByRole('heading', { level: 2, name: 'Today' })).toBeNull()

    await chooseInCell(user, 'Digest', 'Index')
    expect(await screen.findByRole('heading', { level: 2, name: 'Today' })).toBeDefined()
    expect(screen.queryByRole('heading', { level: 2, name: 'Developing' })).toBeNull()
  })
})

describe('the Reader opened from Stories', () => {
  it('walks every entry in the Front page order, and ends at the last', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Not placed' }))
    await reading('Not placed')

    for (const title of FRONT_PAGE_ORDER.slice(1)) {
      await waitFor(() => expect(main().textContent).toContain(`Next${title}`))
      await user.keyboard('j')
      await reading(title)
    }
    expect(screen.queryByText('Next')).toBeNull()
    expect(screen.queryByText('Next in the Digest')).toBeNull()
    await user.keyboard('j')
    expect(window.location.pathname).toBe('/reader/9')

    for (const title of FRONT_PAGE_ORDER.slice(0, -1).toReversed()) {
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
    await frontPageReady()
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
        overview: 'Resorted edition.',
        standouts: [{ entry: entry(1, 'Moved'), note: 'Resorted pick.' }],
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

    expect(await frontPageReady()).toBeDefined()
    expect(asked(api, '/api/stories')).toBe(1)
  })

  it('is there again after a Feed opened from it, with the save made there', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await frontPageReady()
    await user.click(within(rowOf('Flood in the valley')).getByRole('link', { name: 'Field Notes' }))
    await user.click(await screen.findByRole('button', { name: 'Save Flood in the valley' }))
    await screen.findByRole('button', { name: 'Saved Flood in the valley' })
    await user.click(screen.getByRole('link', { name: 'Back' }))

    await frontPageReady()
    expect(screen.getByRole('button', { name: 'Saved Flood in the valley' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Save Valley floods' })).toBeDefined()
    expect(asked(api, '/api/stories')).toBe(1)
  })

  it('shows a save made in the Reader, in Standouts and under Not yet sorted', async () => {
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
    await frontPageReady()
    await user.click(within(rowOf('Weir, part one')).getByRole('link', { name: 'Field Notes' }))
    const cell = await openCell(user, 'Feed')
    await user.click(within(cell).getByRole('button', { name: 'Unsubscribe' }))
    await user.click(await screen.findByRole('button', { name: 'Unsubscribe from Field Notes' }))
    await waitFor(() => expect(window.location.pathname).toBe('/feeds'))
    changedMeanwhile(api)

    act(() => window.history.go(-2))

    expect(await screen.findByText('Resorted edition.')).toBeDefined()
  })

  it('loads anew once a Feed is renamed', async () => {
    const api = serving().on('PUT /api/feeds/1/details', {
      body: { customTitle: 'Morning Notes', customDescription: null, title: 'Morning Notes', description: null },
    })
    open()
    const user = userEvent.setup()
    await frontPageReady()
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

    expect(await screen.findByText('Resorted edition.')).toBeDefined()
  })

  it('loads anew when the Digest is chosen in the top bar from another screen', async () => {
    const api = serving()
    open()
    const user = userEvent.setup()
    await frontPageReady()
    const bar = within(screen.getByRole('navigation', { name: 'Navigation' }))
    await user.click(bar.getByRole('link', { name: 'Library' }))
    changedMeanwhile(api)
    await user.click(bar.getByRole('link', { name: 'Digest' }))

    expect(await screen.findByText('Resorted edition.')).toBeDefined()
    expect(asked(api, '/api/stories')).toBe(2)
  })

  it('loads anew when the page is reloaded', async () => {
    const api = serving()
    const first = open()
    await frontPageReady()
    changedMeanwhile(api)

    first.unmount()
    render(<App />)

    expect(await screen.findByText('Resorted edition.')).toBeDefined()
  })
})
