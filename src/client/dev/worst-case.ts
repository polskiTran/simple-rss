import {
  ACCOUNT_FAILURES,
  DEFAULT_MODEL,
  type DateKey,
  dateKeySchema,
  type DigestCalendar,
  type Digest,
  type DigestItem,
  type FeedDetail,
  type FeedItems,
  LIBRARY_PAGE_SIZE,
  type Library,
  type LibraryItem,
  type MarkedText,
  type ModelAccess,
  type ReaderArticle,
  type ReaderItem,
  MAX_FEED_TITLE_LENGTH,
  SORT_FAILURES,
  type Stories,
  type Story,
  type StoryEntry,
  SEARCH_RESULT_LIMIT,
  SEARCH_SUBSCRIPTION_LIMIT,
  type SearchResult,
  type SearchResults,
  type SearchSubscriptionMatch,
  searchRequestSchema,
  type SubscriptionList,
  type SubscriptionSummary,
  UNTITLED_FEED_ITEM_TITLE,
  utcDayKey,
} from '../../shared/api.js'
import { TYPICAL_FEEDS, TYPICAL_TOPICS, TYPICAL_WAITING, type TypicalEntry } from './typical-day.js'

const DATASETS = ['demo', 'typical', 'worst', 'empty', 'one', 'huge'] as const
type Dataset = (typeof DATASETS)[number]
const LABELS = {
  demo: 'Demo data',
  typical: 'Typical day',
  worst: 'Worst case',
  empty: 'Empty',
  one: 'One',
  huge: '1,000 rows',
} as const satisfies Record<Dataset, string>
const STORAGE_KEY = 'break-ui:data'

const day = (key: string) => dateKeySchema.parse(key)

const TODAY = day('2026-10-22')
const YESTERDAY = day('2026-10-21')
const TWO_DAYS_AGO = day('2026-10-20')
const LAST_YEAR = day('2025-12-31')

function isDataset(value: string | null): value is Dataset {
  return DATASETS.some((dataset) => dataset === value)
}

function chosenDataset(): Dataset {
  const fromUrl = new URLSearchParams(window.location.search).get('data')
  try {
    if (isDataset(fromUrl)) sessionStorage.setItem(STORAGE_KEY, fromUrl)
    const stored = sessionStorage.getItem(STORAGE_KEY)
    return isDataset(stored) ? stored : 'demo'
  } catch {
    return isDataset(fromUrl) ? fromUrl : 'demo'
  }
}

const quietCadence = Array.from({ length: 30 }, () => 0)
const busyCadence = Array.from({ length: 30 }, (_, day) => (day % 3 === 0 ? 1_284 : day % 2))
const sparseCadence = Array.from({ length: 30 }, (_, day) => (day === 29 ? 1 : 0))
const dailyCadence = Array.from({ length: 30 }, (_, day) => (day % 3 === 2 ? 0 : 2))
const weeklyCadence = Array.from({ length: 30 }, (_, day) => (day % 6 === 0 ? 1 : 0))

interface FeedSeed {
  readonly title: string
  readonly description?: string
  readonly domain: string
  readonly homePageUrl?: string
  readonly cadence?: readonly number[]
  readonly availability?: SubscriptionSummary['availability']
}

const available: SubscriptionSummary['availability'] = {
  state: 'available',
  lastCheckedAt: `${TODAY}T08:00:00Z`,
  lastSuccessDate: TODAY,
  consecutiveFailures: 0,
  category: null,
}

const WORST_FEEDS: readonly FeedSeed[] = [
  {
    title:
      'Aleksandra Wiśniewska-Kowalczyk — Notatki o projektowaniu systemów rozproszonych, ich nieoczywistych konsekwencjach i ludziach, którzy je utrzymują',
    description:
      'Długie eseje o infrastrukturze, zespołach i kompromisach. Publikowane nieregularnie, zwykle w niedzielę wieczorem, czasem trzy naraz.',
    domain: 'aleksandra.wisniewska-kowalczyk.example.com',
    homePageUrl: 'https://aleksandra.wisniewska-kowalczyk.example.com/notatki/',
    cadence: dailyCadence,
  },
  {
    title: 'northwind-industries-holdings.example.com',
    domain: 'ops.sub.department.region.northwind-industries-holdings.example.co.uk',
    cadence: busyCadence,
  },
  { title: 'Jo', domain: 'jo.example.org', homePageUrl: 'https://jo.example.org/', cadence: sparseCadence },
  {
    title: '王秀英的技术博客',
    domain: 'wang.example.cn',
    homePageUrl: 'https://wang.example.cn/',
    cadence: weeklyCadence,
  },
  {
    title: 'نور الهدى عبد الرحمن — مدونة التصميم',
    domain: 'noor.example.sa',
    homePageUrl: 'https://noor.example.sa/',
    cadence: sparseCadence,
  },
  { title: '👩🏽‍💻 Priya ships things', domain: 'priya.example.dev', homePageUrl: 'https://priya.example.dev/' },
  {
    title: 'Benachrichtigungseinstellungsverwaltungsblog',
    domain: 'benachrichtigung.example.de',
    homePageUrl: 'https://benachrichtigung.example.de/',
    availability: {
      state: 'unavailable',
      lastCheckedAt: `${TODAY}T07:30:00Z`,
      lastSuccessDate: LAST_YEAR,
      consecutiveFailures: 1_284,
      category: 'unsupported_content',
    },
  },
  {
    title: 'Đặng Thị Ngọc Hân — Ghi chép thiết kế',
    domain: 'han.example.vn',
    homePageUrl: 'https://han.example.vn/',
    availability: {
      state: 'unchecked',
      lastCheckedAt: null,
      lastSuccessDate: null,
      consecutiveFailures: 0,
      category: null,
    },
  },
  {
    title: '<script>alert(1)</script> &amp; **Bold** Weekly',
    domain: 'escape.example.com',
    homePageUrl: 'https://escape.example.com/',
    cadence: busyCadence,
  },
  {
    title: 'Never reached',
    domain: 'gone.example.net',
    availability: {
      state: 'unavailable',
      lastCheckedAt: `${TODAY}T07:30:00Z`,
      lastSuccessDate: null,
      consecutiveFailures: 3,
      category: 'timeout',
    },
  },
  { title: 'Engineering', domain: 'blog.example.com', homePageUrl: 'https://blog.example.com/', cadence: busyCadence },
  { title: 'Engineering', domain: 'eng.example.org', homePageUrl: 'https://eng.example.org/', cadence: busyCadence },
]

function cadenceOf(activeDays: number, perDay: number): readonly number[] {
  return Array.from({ length: 30 }, (_, index) =>
    Math.floor(((index + 1) * activeDays) / 30) > Math.floor((index * activeDays) / 30) ? perDay : 0,
  )
}

function subscription(seed: FeedSeed, index: number): SubscriptionSummary {
  return {
    feedId: index + 1,
    title: seed.title,
    description: seed.description ?? null,
    domain: seed.domain,
    homePageUrl: seed.homePageUrl ?? null,
    enteredUrl: `https://${seed.domain}/feed.xml`,
    resolvedUrl: `https://${seed.domain}/feed.xml`,
    readingSource: 'original-webpage',
    subscribedAt: `2026-0${(index % 9) + 1}-15T12:00:00Z`,
    cadence: [...(seed.cadence ?? quietCadence)],
    availability: seed.availability ?? available,
  }
}

function hugeFeeds(): FeedSeed[] {
  return Array.from({ length: 1_000 }, (_, index) => {
    const seed = WORST_FEEDS[index % WORST_FEEDS.length] ?? { title: 'Feed', domain: 'feed.example.com' }
    return { ...seed, title: `${seed.title} ${index + 1}` }
  })
}

function feedsOf(dataset: Exclude<Dataset, 'demo'>): SubscriptionSummary[] {
  switch (dataset) {
    case 'typical':
      return TYPICAL_FEEDS.map(({ activeDays, perDay, ...seed }, index) =>
        subscription({ ...seed, cadence: cadenceOf(activeDays, perDay) }, index),
      )
    case 'worst':
      return WORST_FEEDS.map(subscription)
    case 'empty':
      return []
    case 'one':
      return [subscription({ title: 'Jo', domain: 'jo.example.org', cadence: sparseCadence }, 0)]
    case 'huge':
      return hugeFeeds().map(subscription)
  }
}

const LONG_TITLE =
  'Why we rewrote our entire distributed job scheduler three times in eighteen months, what each rewrite taught us about consensus, backpressure and on-call fatigue, and why the fourth version is, against every instinct we had, a single SQLite file on one machine'
const POST_TITLE =
  'Small thread on what happened to our deploy pipeline last night, because a few of you asked and I think the failure mode is genuinely interesting: at 02:14 the artifact cache filled up, the cleanup job that was supposed to run at 02:00 had been silently disabled in a config migration three weeks ago, and every build after that point started falling back to a cold cache, which pushed build times from four minutes to forty-one, which tripped the deploy timeout, which the on-call runbook told us to fix by retrying, which made it worse. 1/9 #devops #postmortem'.slice(
    0,
    MAX_FEED_TITLE_LENGTH,
  )
const LONG_SUMMARY =
  `${'In the spring we noticed that the scheduler was dropping roughly one job in ten thousand under load. '.repeat(20)}`.trim()

interface ItemSeed {
  readonly feed: number
  readonly title: string
  readonly time: string
  readonly summary?: string
  readonly saved?: boolean
  readonly link?: string | null
  readonly image?: string
}

function picture(width: number, height: number, hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="oklch(0.78 0.05 ${hue})"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const WORST_TODAY: readonly ItemSeed[] = [
  { feed: 1, title: LONG_TITLE, time: '23:59', summary: LONG_SUMMARY, saved: true, image: picture(1600, 900, 250) },
  {
    feed: 2,
    title:
      'https://northwind-industries-holdings.example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved',
    time: '22:10',
  },
  { feed: 3, title: 'J', time: '21:00', link: null },
  {
    feed: 4,
    title: '分布式系统中的一致性问题：从理论到实践的完整指南（第三部分）',
    time: '20:45',
    image: picture(600, 1400, 150),
  },
  { feed: 5, title: 'لماذا نعيد تصميم كل شيء من الصفر؟', time: '19:30', image: picture(3000, 500, 35) },
  { feed: 6, title: '🦊🦊🦊 Shipping notes, week 42 👩🏽‍💻', time: '18:00', image: picture(1000, 1000, 82) },
  { feed: 6, title: POST_TITLE, time: '17:45' },
  ...['17:40', '17:35', '17:30', '17:25'].map((time, index) => ({
    feed: 6,
    title: `Shipping notes, week ${41 - index}`,
    time,
  })),
  { feed: 8, title: UNTITLED_FEED_ITEM_TITLE, time: '17:15' },
  {
    feed: 9,
    title: '<b>Release</b> &amp; notes — **v2.0** is out',
    time: '16:00',
    summary: '<script>alert(1)</script>',
    image: '/api/items/0/image',
  },
  ...Array.from({ length: 1_284 }, (_, index) => ({
    feed: 2,
    title: `Build ${1_284 - index} passed on main — northwind-industries-holdings/monorepo@9f8e7d6c5b4a`,
    time: `${String(Math.floor((1_283 - index) / 60) % 24).padStart(2, '0')}:${String((1_283 - index) % 60).padStart(2, '0')}`,
  })),
  { feed: 11, title: 'Engineering update', time: '09:00' },
  { feed: 12, title: 'Engineering update', time: '08:00' },
  { feed: 7, title: 'Ein Beitrag', time: '00:00' },
]

function feedTitle(feeds: readonly SubscriptionSummary[], feedId: number): string {
  return feeds.find((feed) => feed.feedId === feedId)?.title ?? 'Unsubscribed feed'
}

let nextItemId = 1

function digestItem(seed: ItemSeed, date: string, feeds: readonly SubscriptionSummary[]): DigestItem {
  const at = `${date}T${seed.time}:00Z`
  return {
    feedItemId: nextItemId++,
    title: seed.title,
    feedId: seed.feed,
    feedTitle: feedTitle(feeds, seed.feed),
    link: seed.link === undefined ? `https://example.com/items/${nextItemId}` : seed.link,
    publishedAt: at,
    displayTime: seed.time,
    imageUrl: seed.image ?? null,
    summary: seed.summary ?? null,
    summaryRepeatsFeedContent: false,
    firstSeenAt: at,
    saved: seed.saved ?? false,
  }
}

function digestOf(dataset: Exclude<Dataset, 'demo'>): Digest {
  nextItemId = 1
  const feeds = feedsOf(dataset)
  switch (dataset) {
    case 'typical': {
      const byDay = Map.groupBy(
        entriesIn(storiesOf(dataset)).sort((a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt)),
        ({ date }) => date,
      )
      return {
        today: TODAY,
        groups: [...byDay].map(([date, entries]) => ({ date, items: entries })),
        nextFrom: null,
      }
    }
    case 'worst':
      return {
        today: TODAY,
        groups: [
          {
            date: TODAY,
            items: WORST_TODAY.map((seed) => digestItem(seed, TODAY, feeds)),
          },
          {
            date: YESTERDAY,
            items: [digestItem({ feed: 3, title: 'One item yesterday', time: '12:00' }, YESTERDAY, feeds)],
          },
          {
            date: LAST_YEAR,
            items: [
              digestItem({ feed: 1, title: 'New Year’s Eve, across a year boundary', time: '23:30' }, LAST_YEAR, feeds),
            ],
          },
        ],
        nextFrom: day('2025-12-30'),
      }
    case 'empty':
      return { today: TODAY, groups: [], nextFrom: null }
    case 'one':
      return {
        today: TODAY,
        groups: [{ date: TODAY, items: [digestItem({ feed: 1, title: 'One', time: '09:00' }, TODAY, feeds)] }],
        nextFrom: null,
      }
    case 'huge':
      return {
        today: TODAY,
        groups: [
          {
            date: TODAY,
            items: feeds.map((feed, index) =>
              digestItem({ feed: feed.feedId, title: `${feed.title}: item ${index + 1}`, time: '12:00' }, TODAY, feeds),
            ),
          },
        ],
        nextFrom: null,
      }
  }
}

const NOW = `${TODAY}T17:00:00Z`
const FIRST_STORY_ENTRY_ID = 10_001

function typicalEntry({ hoursAgo, ...entry }: TypicalEntry): EntrySeed {
  const at = new Date(Date.parse(NOW) - hoursAgo * 3_600_000).toISOString()
  return { ...entry, date: day(at.slice(0, 10)), time: at.slice(11, 16) }
}

interface EntrySeed extends ItemSeed {
  readonly date?: DateKey
  readonly gist?: string | null
  readonly alsoIn?: readonly number[]
}

interface StorySeed {
  readonly sentence?: string | undefined
  readonly entries: readonly EntrySeed[]
}

interface StoriesSeed {
  readonly waiting: readonly EntrySeed[]
  readonly topics: readonly { readonly name: string; readonly stories: readonly StorySeed[] }[]
}

const LONGEST_GIST = `${LONG_SUMMARY.slice(0, 299)}.`
const RTL_GIST = 'يشرح لماذا قد يكون البدء من الصفر أقل كلفة من إصلاح ما تراكم، ومتى لا يكون كذلك أبدًا.'

const WORST_STORIES: StoriesSeed = {
  waiting: [
    { feed: 1, title: LONG_TITLE, time: '16:59', gist: LONGEST_GIST, saved: true, alsoIn: [2, 5, 7, 1] },
    { feed: 2, title: WORST_TODAY[1]?.title ?? '', time: '16:10', gist: null },
    { feed: 3, title: 'J', time: '16:00', gist: 'J.' },
    { feed: 8, title: UNTITLED_FEED_ITEM_TITLE, time: '15:15' },
  ],
  topics: [
    {
      name: 'Konsekwencje nieoczywistych decyzji architektonicznych w systemach rozproszonych',
      stories: [
        {
          sentence: LONGEST_GIST,
          entries: WORST_FEEDS.map((_, index) => ({
            feed: index + 1,
            title: index === 3 ? LONG_TITLE : `Coverage number ${index + 1}`,
            time: `0${index % 10}:00`,
            date: YESTERDAY,
            gist: 'Never shown under a sentence.',
            saved: index % 5 === 1,
            alsoIn: index === 5 ? [3, 7] : [],
          })),
        },
        {
          entries: [
            { feed: 3, title: 'Two publishers and no sentence', time: '10:00', gist: 'Never shown.' },
            { feed: 4, title: '分布式系统中的一致性问题：从理论到实践的完整指南（第三部分）', time: '11:00' },
          ],
        },
        {
          entries: [
            {
              feed: 9,
              title: '<b>Release</b> &amp; notes — **v2.0** is out',
              time: '20:00',
              date: TWO_DAYS_AGO,
              gist: '<img src=x onerror=alert(1)> **Bold** claims & [a link](https://example.com).',
              saved: true,
            },
            { feed: 9, title: LONG_TITLE, time: '09:00', gist: LONGEST_GIST },
            { feed: 9, title: 'Release notes, continued', time: '09:30' },
          ],
        },
      ],
    },
    {
      name: 'لماذا نعيد تصميم كل شيء',
      stories: [
        {
          entries: [
            { feed: 5, title: 'لماذا نعيد تصميم كل شيء من الصفر؟', time: '12:30', gist: RTL_GIST, alsoIn: [3] },
          ],
        },
        {
          sentence: RTL_GIST,
          entries: [
            { feed: 5, title: 'الجزء الأول', time: '12:00' },
            { feed: 6, title: 'Part two', time: '13:00' },
          ],
        },
      ],
    },
    {
      name: '<i>Markup</i> & **stars**',
      stories: [{ entries: [{ feed: 6, title: POST_TITLE, time: '07:45', gist: null }] }],
    },
    {
      name: 'Benachrichtigungseinstellungsverwaltungsoberflächenprogrammierschnittstellenfrag',
      stories: [{ entries: [{ feed: 7, title: 'Ein Beitrag', time: '00:00' }] }],
    },
    ...Array.from({ length: 36 }, (_, index) => ({
      name: `Subject ${index + 1}`,
      stories: [{ entries: [{ feed: 11, title: 'Engineering update', time: '09:00', gist: 'Reports on the week.' }] }],
    })),
  ],
}

function storiesSeedOf(dataset: Exclude<Dataset, 'demo'>): StoriesSeed {
  switch (dataset) {
    case 'typical':
      return {
        waiting: TYPICAL_WAITING.map(typicalEntry),
        topics: TYPICAL_TOPICS.map(({ name, stories }) => ({
          name,
          stories: stories.map(({ sentence, entries }) => ({ sentence, entries: entries.map(typicalEntry) })),
        })),
      }
    case 'worst':
      return WORST_STORIES
    case 'empty':
      return { waiting: [], topics: [] }
    case 'one':
      return {
        waiting: [],
        topics: [
          { name: 'One', stories: [{ entries: [{ feed: 1, title: 'One', time: '09:00', gist: 'Counts to one.' }] }] },
        ],
      }
    case 'huge':
      return {
        waiting: [],
        topics: Array.from({ length: 10 }, (_, topic) => ({
          name: `Subject ${topic + 1}`,
          stories: Array.from({ length: 50 }, (_, index) => ({
            entries: [
              {
                feed: topic * 50 + index + 1,
                title: `Item ${topic * 50 + index + 1}`,
                time: '12:00',
                gist: 'Says one thing.',
              },
            ],
          })),
        })),
      }
  }
}

function storiesOf(dataset: Exclude<Dataset, 'demo'>): Arranged {
  const feeds = feedsOf(dataset)
  const seed = storiesSeedOf(dataset)
  let nextEntryId = FIRST_STORY_ENTRY_ID
  const entryOf = ({ date = TODAY, gist = null, alsoIn = [], ...item }: EntrySeed): StoryEntry => ({
    ...digestItem(item, date, feeds),
    feedItemId: nextEntryId++,
    date,
    gist,
    alsoIn: alsoIn.map((feedId) => ({ feedId, feedTitle: feedTitle(feeds, feedId) })),
  })
  const publisherOf = (feedId: number) => feeds.find((feed) => feed.feedId === feedId)?.domain ?? 'example.com'
  const storyOf = ({ sentence, entries }: StorySeed): Story => ({
    storyId: nextEntryId,
    sentence: sentence ?? null,
    publishers: [...new Set(entries.map(({ feed }) => publisherOf(feed)))],
    entries: entries.map(entryOf),
  })
  const builtTopics = seed.topics.map(({ name, stories }, index) => {
    const builtStories = stories.map(storyOf)
    const topicEntries = builtStories.flatMap((story) => story.entries)
    const first = topicEntries[0]
    const second = topicEntries[1]
    return {
      topicId: index + 1,
      name,
      briefing: first
        ? [
            { kind: 'text' as const, text: `${name} brought together recent notes from ` },
            { kind: 'citation' as const, feedItemId: first.feedItemId, feedTitle: first.feedTitle },
            ...(second
              ? [
                  { kind: 'text' as const, text: ' ' },
                  { kind: 'citation' as const, feedItemId: second.feedItemId, feedTitle: second.feedTitle },
                ]
              : []),
            { kind: 'text' as const, text: '.' },
          ]
        : [],
      stories: builtStories,
    }
  })
  const developing = builtTopics
    .flatMap((topic) => topic.stories)
    .filter((story) => story.entries.length >= 2 && story.sentence !== null)
    .slice(0, 4)
    .map((story, index) => ({
      developingId: index + 1,
      sentence: story.sentence ?? '',
      entries: story.entries,
    }))
  const devIds = new Set(developing.flatMap((cluster) => cluster.entries.map((entry) => entry.feedItemId)))
  const standouts = builtTopics
    .flatMap((topic) => topic.stories.flatMap((story) => story.entries))
    .filter((entry) => !devIds.has(entry.feedItemId) && entry.gist !== null)
    .slice(0, 6)
    .map((entry) => ({ entry, note: entry.gist ?? '' }))
  return {
    kind: 'arranged',
    today: TODAY,
    model: dataset === 'worst' ? MODEL : DEFAULT_MODEL,
    sortedAt: dataset === 'worst' ? { date: LAST_YEAR, displayTime: '23:50' } : { date: TODAY, displayTime: '16:50' },
    failure: null,
    overview:
      builtTopics.length > 0
        ? 'Recent feeds covered distributed systems architecture, runtime engineering notes, and quieter long-form essays across your subscriptions.'
        : null,
    developing,
    standouts,
    notYetSorted: seed.waiting.map(entryOf),
    topics: builtTopics,
  }
}

type Arranged = Extract<Stories, { kind: 'arranged' }>

function entriesIn({ notYetSorted, topics }: Arranged): StoryEntry[] {
  return [...notYetSorted, ...topics.flatMap(({ stories }) => stories.flatMap(({ entries }) => entries))]
}

const STORIES_STATES = [
  ...ACCOUNT_FAILURES,
  ...SORT_FAILURES,
  'no-key',
  'no-feeds',
  'nothing',
  'first-run',
  'loading',
  'unavailable',
  'unreachable',
] as const
type StoriesState = (typeof STORIES_STATES)[number]

function chosenStoriesState(): StoriesState | undefined {
  const chosen = new URLSearchParams(window.location.search).get('stories')
  return STORIES_STATES.find((state) => state === chosen)
}

function storiesIn(state: StoriesState | undefined, dataset: Exclude<Dataset, 'demo'>): Stories {
  const arranged = storiesOf(dataset)
  switch (state) {
    case 'no-key':
      return { kind: 'unconfigured' }
    case 'no-feeds':
    case 'nothing':
      return { ...arranged, notYetSorted: [], topics: [] }
    case 'first-run':
      return {
        ...arranged,
        sortedAt: null,
        notYetSorted: entriesIn(arranged).sort((a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt)),
        topics: [],
      }
    case undefined:
    case 'loading':
    case 'unavailable':
    case 'unreachable':
      return arranged
    default:
      return { ...arranged, failure: state }
  }
}

function calendarOf(dataset: Exclude<Dataset, 'demo'>): DigestCalendar {
  const listed = new Map(digestOf(dataset).groups.map((group) => [group.date, group.items.length]))
  const days = Array.from({ length: 26 * 7 }, (_, index) => {
    const date = utcDayKey(Date.parse(`${TODAY}T12:00:00Z`) - (26 * 7 - 1 - index) * 86_400_000)
    const filler = dataset === 'worst' ? (index % 5 === 0 ? 1_284 : index % 3) : 0
    return { date, count: listed.get(date) ?? filler }
  })
  return { today: TODAY, days, subscriptions: feedsOf(dataset).length }
}

function libraryOf(dataset: Exclude<Dataset, 'demo'>): Library {
  const feeds = feedsOf(dataset)
  const item = (seed: ItemSeed, savedDate: DateKey, subscribed = true): LibraryItem => ({
    feedItemId: nextItemId++,
    title: seed.title,
    feedId: seed.feed,
    feedTitle: subscribed ? feedTitle(feeds, seed.feed) : 'A feed you unsubscribed from long ago',
    subscribed,
    link: seed.link === undefined ? 'https://example.com/item' : seed.link,
    publishedAt: `${savedDate}T${seed.time}:00Z`,
    firstSeenAt: `${savedDate}T${seed.time}:00Z`,
    date: savedDate,
    displayTime: seed.time,
    summary: seed.summary ?? null,
    summaryRepeatsFeedContent: false,
    savedAt: `${savedDate}T${seed.time}:00Z`,
    savedDate,
  })
  switch (dataset) {
    case 'typical': {
      const saved = entriesIn(storiesOf(dataset)).filter((entry) => entry.saved)
      return {
        today: TODAY,
        total: saved.length,
        items: saved.map((entry) => ({
          ...entry,
          subscribed: true,
          savedAt: entry.firstSeenAt,
          savedDate: entry.date,
        })),
        nextCursor: null,
      }
    }
    case 'worst':
      return {
        today: TODAY,
        total: 1_284,
        items: [
          item({ feed: 1, title: LONG_TITLE, time: '23:59' }, TODAY),
          item({ feed: 2, title: WORST_TODAY[1]?.title ?? '', time: '10:00' }, YESTERDAY),
          item({ feed: 99, title: 'Saved from a Feed that is gone', time: '09:00' }, LAST_YEAR, false),
          item({ feed: 3, title: 'J', time: '08:00', link: null }, day('1970-01-01')),
        ],
        nextCursor: 'more',
      }
    case 'empty':
      return { today: TODAY, total: 0, items: [], nextCursor: null }
    case 'one':
      return {
        today: TODAY,
        total: 1,
        items: [item({ feed: 1, title: 'One', time: '09:00' }, TODAY)],
        nextCursor: null,
      }
    case 'huge':
      return {
        today: TODAY,
        total: 1_000,
        items: feeds
          .slice(0, LIBRARY_PAGE_SIZE)
          .map((feed) => item({ feed: feed.feedId, title: `${feed.title}: saved`, time: '12:00' }, TODAY)),
        nextCursor: 'more',
      }
  }
}

function feedDetailOf(dataset: Exclude<Dataset, 'demo'>, feedId: number): FeedDetail | undefined {
  const feed = feedsOf(dataset).find((candidate) => candidate.feedId === feedId)
  if (!feed) return undefined
  return {
    ...feed,
    reportedTitle: feed.title,
    customTitle: null,
    reportedDescription: feed.description,
    customDescription: null,
    schedule: { pollingIntervalMinutes: 1440, nextPollAt: `${TODAY}T23:00:00Z` },
    subscribedDate: day(feed.subscribedAt.slice(0, 10)),
    cadence: calendarOf(dataset).days.map((observed, index, days) => {
      const recent = feed.cadence[index - (days.length - feed.cadence.length)]
      return recent === undefined ? observed : { ...observed, count: recent }
    }),
  }
}

function feedItemsOf(dataset: Exclude<Dataset, 'demo'>, feedId: number): FeedItems {
  const digest = digestOf(dataset)
  return {
    items: digest.groups.flatMap((group) =>
      group.items
        .filter((item) => item.feedId === feedId)
        .map((item) => ({
          feedItemId: item.feedItemId,
          title: item.title,
          link: item.link,
          publishedAt: item.publishedAt,
          firstSeenAt: item.firstSeenAt,
          date: group.date,
          displayTime: item.displayTime,
          summary: item.summary,
          summaryRepeatsFeedContent: false,
          saved: item.saved,
        })),
    ),
    nextFrom: null,
  }
}

const ARTICLE = [
  'The scheduler dropped roughly one job in ten thousand under load, and for a long time *nobody* could say why.[^1]',
  '## What we measured',
  'Every job carried a trace from enqueue to completion, as the [tracing guide](https://docs.example.com/tracing) describes. The gaps clustered around **leader elections**, where a job acknowledged by the old leader never reached the new one.',
  '- Enqueue latency stayed flat\n- Completion latency doubled during elections\n- Lost jobs were always acknowledged',
  '## What we changed',
  'We moved acknowledgement after replication, which made enqueue slower and loss impossible. **A job is now acknowledged only after `replicate()` returns.** The patch is at https://git.example.com/scheduler/commit/9f2c4e1a7b3d5f60c8e2a4b6d8f0a1c3e5b7d9f2.',
  '> A job is not accepted until two machines know about it.',
  '```ts\nawait replicate(job)\nacknowledge(job)\n```',
  '### The cost',
  'Enqueue latency rose by four milliseconds at the median and twelve at the tail.',
  '| Percentile | Before | After |\n| --- | --- | --- |\n| p50 | 3 ms | 7 ms |\n| p99 | 18 ms | 30 ms |',
  '---',
  '## What we would do again',
  'Measure the gap before choosing a fix, and keep the fix small enough to delete.',
  '[^1]: The first report came from a customer, not from our [own alerts](https://status.example.com/).',
].join('\n\n')

function readerItemOf(dataset: Exclude<Dataset, 'demo'>, feedItemId: number): ReaderItem | undefined {
  const { today, groups } = digestOf(dataset)
  const listed = [
    ...groups.flatMap((group) => group.items.map((item) => ({ item, date: group.date }))),
    ...(dataset === 'typical' ? [] : entriesIn(storiesOf(dataset)).map((entry) => ({ item: entry, date: entry.date }))),
  ]
  const at = listed.findIndex(({ item }) => item.feedItemId === feedItemId)
  const found = listed[at]
  if (!found) return undefined
  const next = listed[at + 1]?.item
  const { item, date } = found
  return {
    feedItemId,
    title: item.title,
    feedId: item.feedId,
    feedTitle: item.feedTitle,
    link: item.link,
    discussionUrl: item.link === null ? null : 'https://news.example.com/item?id=1',
    publishedAt: item.publishedAt,
    firstSeenAt: item.firstSeenAt,
    date,
    displayTime: item.displayTime,
    today,
    summary: item.summary,
    summaryRepeatsFeedContent: false,
    saved: item.saved,
    readingSource: 'feed-content',
    nextInDigest: next
      ? { feedItemId: next.feedItemId, title: next.title, feedTitle: next.feedTitle, displayTime: next.displayTime }
      : null,
    feedContent: { markdown: ARTICLE, truncated: false, readingTimeMinutes: 2 },
  }
}

function readerArticleOf(feedItemId: number): ReaderArticle {
  return { feedItemId, markdown: `${ARTICLE}\n\nRead on the Original webpage.`, readingTimeMinutes: 3 }
}

function markedIn(text: string, line: string): MarkedText {
  const start = text.toLowerCase().indexOf(line.toLowerCase())
  return { text, matches: line === '' || start < 0 ? [] : [[start, start + line.length]] }
}

function searchOf(dataset: Exclude<Dataset, 'demo'>, query: URLSearchParams): SearchResults | undefined {
  const request = searchRequestSchema.safeParse(Object.fromEntries(query))
  if (!request.success) return undefined
  const { query: line, scope } = request.data
  const feeds = feedsOf(dataset)
  const { today, groups } = digestOf(dataset)
  const hits = groups.flatMap((group) =>
    group.items.map(
      (item): SearchResult => ({
        feedItemId: item.feedItemId,
        title: markedIn(item.title, line),
        feedId: item.feedId,
        feedTitle: item.feedTitle,
        publishedAt: item.publishedAt,
        firstSeenAt: item.firstSeenAt,
        date: group.date,
        displayTime: item.displayTime,
        summary: item.summary,
        summaryRepeatsFeedContent: false,
        saved: item.saved,
        snippet: item.summary === null ? null : markedIn(item.summary, line),
      }),
    ),
  )
  const jumpTo = feeds.map(
    ({ feedId, title, domain, homePageUrl, cadence }): SearchSubscriptionMatch => ({
      feedId,
      title,
      domain,
      homePageUrl,
      cadence,
    }),
  )
  switch (scope.kind) {
    case 'everywhere':
      return {
        scope: 'everywhere',
        today,
        subscriptions: jumpTo.slice(0, SEARCH_SUBSCRIPTION_LIMIT),
        results: hits.slice(0, SEARCH_RESULT_LIMIT),
      }
    case 'saved':
      return { scope: 'saved', today, results: hits.filter((hit) => hit.saved).slice(0, SEARCH_RESULT_LIMIT) }
    case 'subscriptions':
      return { scope: 'subscriptions', today, subscriptions: jumpTo }
    case 'feed': {
      const feed = feeds.find((candidate) => candidate.feedId === scope.feedId)
      if (!feed) return undefined
      return {
        scope: 'feed',
        today,
        feed: { title: feed.title },
        results: hits.filter((hit) => hit.feedId === scope.feedId).slice(0, SEARCH_RESULT_LIMIT),
      }
    }
  }
}

const MODEL = 'cognitivecomputations/dolphin-mistral-24b-venice-edition'

function answer(
  dataset: Exclude<Dataset, 'demo'>,
  storiesState: StoriesState | undefined,
  method: string,
  path: string,
  query: URLSearchParams,
) {
  if (path === '/api/auth/status') return { claimed: true, authenticated: true }
  if (path === '/api/meta') return { name: 'simple-rss', version: '0.0.0-worst-case' }
  if (path === '/api/settings') return { timezone: 'America/Argentina/ComodRivadavia' }
  if (path === '/api/settings/model-access' && method === 'GET') {
    return (
      dataset === 'empty' ? { kind: 'unconfigured' } : { kind: 'configured', keyEnding: '4f2a', model: MODEL }
    ) satisfies ModelAccess
  }
  if (path === '/api/settings/stories-priorities') {
    return { priorities: dataset === 'worst' ? 'Surface quiet blogs and systems posts.' : null }
  }
  if (path === '/api/feeds') {
    return { subscriptions: storiesState === 'no-feeds' ? [] : feedsOf(dataset) } satisfies SubscriptionList
  }
  if (path === '/api/stories') return storiesIn(storiesState, dataset)
  if (path === '/api/digest') {
    const digest = digestOf(dataset)
    const parsedFrom = dateKeySchema.safeParse(query.get('from'))
    if (!parsedFrom.success) return digest
    const from = parsedFrom.data
    if (from !== digest.nextFrom) return { ...digest, groups: digest.groups.filter((group) => group.date <= from) }
    const feeds = feedsOf(dataset)
    return {
      today: digest.today,
      groups: [from, day('2025-12-29')].map((date) => ({
        date,
        items: [1, 3].map((feed) => digestItem({ feed, title: `An older item, ${date}`, time: '08:00' }, date, feeds)),
      })),
      nextFrom: null,
    } satisfies Digest
  }
  if (path === '/api/digest/days') return calendarOf(dataset)
  if (path === '/api/library') return libraryOf(dataset)
  if (path === '/api/search') return searchOf(dataset, query)
  const library = path.match(/^\/api\/library\/(\d+)$/)
  if (library) {
    const saved = method === 'PUT'
    return { feedItemId: Number(library[1]), saved, savedAt: saved ? new Date().toISOString() : null }
  }
  const article = path.match(/^\/api\/items\/(\d+)\/reader$/)
  if (article) return readerArticleOf(Number(article[1]))
  const reader = path.match(/^\/api\/items\/(\d+)$/)
  if (reader) return readerItemOf(dataset, Number(reader[1]))
  const items = path.match(/^\/api\/feeds\/(\d+)\/items$/)
  if (items) return feedItemsOf(dataset, Number(items[1]))
  const detail = path.match(/^\/api\/feeds\/(\d+)$/)
  if (detail && method === 'GET') return feedDetailOf(dataset, Number(detail[1]))
  return undefined
}

const SLOW_MS = 1500
const SLOW_KEY = 'break-ui:slow'

function slowed() {
  try {
    return sessionStorage.getItem(SLOW_KEY) === 'on'
  } catch {
    return false
  }
}

export function install() {
  const dataset = chosenDataset()
  const storiesState = chosenStoriesState()
  mountToggle(dataset)

  const realFetch = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    if (slowed() && url.pathname.startsWith('/api/')) await new Promise((resolve) => setTimeout(resolve, SLOW_MS))
    if (url.pathname === '/api/stories' && storiesState !== undefined) {
      if (storiesState === 'loading') await new Promise(() => {})
      if (storiesState === 'unavailable') return new Response(null, { status: 503 })
      if (storiesState === 'unreachable') throw new TypeError('Failed to fetch')
    }
    const body = dataset === 'demo' ? undefined : answer(dataset, storiesState, method, url.pathname, url.searchParams)
    if (body === undefined) return realFetch(input, init)
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  }
}

function mountToggle(active: Dataset) {
  const bar = document.createElement('div')
  bar.setAttribute('role', 'radiogroup')
  bar.setAttribute('aria-label', 'Dev data')
  bar.style.cssText =
    'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;gap:2px;padding:3px;background:#e5e5e5;border-radius:999px;font:500 12px system-ui,sans-serif;box-shadow:0 1px 3px rgb(0 0 0/.2)'
  for (const dataset of DATASETS) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = LABELS[dataset]
    button.setAttribute('role', 'radio')
    button.setAttribute('aria-checked', String(dataset === active))
    button.style.cssText = `border:0;border-radius:999px;padding:4px 10px;cursor:pointer;color:#111;background:${dataset === active ? '#fff' : 'transparent'}`
    button.addEventListener('click', () => {
      try {
        sessionStorage.setItem(STORAGE_KEY, dataset)
      } catch {}
      const url = new URL(window.location.href)
      url.searchParams.set('data', dataset)
      window.location.replace(url)
    })
    bar.append(button)
  }
  const slow = document.createElement('button')
  slow.type = 'button'
  slow.textContent = 'Slow'
  slow.setAttribute('aria-pressed', String(slowed()))
  slow.style.cssText = `border:0;border-radius:999px;padding:4px 10px;cursor:pointer;color:${slowed() ? '#fff' : '#111'};background:${slowed() ? '#111' : 'transparent'}`
  slow.addEventListener('click', () => {
    try {
      if (slowed()) sessionStorage.removeItem(SLOW_KEY)
      else sessionStorage.setItem(SLOW_KEY, 'on')
    } catch {}
    window.location.reload()
  })
  bar.append(slow)
  document.body.append(bar)
}
