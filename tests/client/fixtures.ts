import {
  type DateKey,
  dateKeySchema,
  type Digest,
  type DigestGroup,
  type DigestItem,
  type FeedAvailability,
  type FeedDetail,
  type FeedItemRow,
  type FeedItems,
  type FeedPreview,
  type Library,
  type LibraryItem,
  type ReaderArticle,
  type ReaderItem,
  type SearchResult,
  type Stories,
  type StoryEntry,
  type SubscriptionSummary,
} from '../../src/shared/api.js'

export const day = (key: string): DateKey => dateKeySchema.parse(key)

const TODAY = day('2026-08-08')

type AvailabilityIn<State extends FeedAvailability['state']> = Extract<FeedAvailability, { state: State }>

export const availability = (overrides: Partial<AvailabilityIn<'available'>> = {}): FeedAvailability => ({
  state: 'available',
  lastCheckedAt: '2026-08-08T09:00:00.000Z',
  lastSuccessDate: TODAY,
  consecutiveFailures: 0,
  category: null,
  ...overrides,
})

export const unavailable = (overrides: Partial<AvailabilityIn<'unavailable'>> = {}): FeedAvailability => ({
  state: 'unavailable',
  lastCheckedAt: '2026-08-08T09:00:00.000Z',
  lastSuccessDate: day('2026-08-05'),
  consecutiveFailures: 3,
  category: 'http_error',
  ...overrides,
})

export const UNCHECKED: FeedAvailability = {
  state: 'unchecked',
  lastCheckedAt: null,
  lastSuccessDate: null,
  consecutiveFailures: 0,
  category: null,
}

const FEED = {
  feedId: 1,
  title: 'Field Notes',
  description: null,
  domain: 'journal.example',
  homePageUrl: 'https://journal.example/',
  enteredUrl: 'https://journal.example/feed',
  resolvedUrl: 'https://feeds.example/journal.xml',
  readingSource: 'original-webpage',
} as const satisfies Partial<FeedDetail>

export const subscription = (overrides: Partial<SubscriptionSummary> = {}): SubscriptionSummary => ({
  ...FEED,
  subscribedAt: '2026-08-01T09:00:00.000Z',
  cadence: Array.from({ length: 30 }, () => 0),
  availability: availability(),
  ...overrides,
})

export const feedPreview = (overrides: Partial<FeedPreview> = {}): FeedPreview => ({
  feedUrl: FEED.enteredUrl,
  title: FEED.title,
  domain: FEED.domain,
  homePageUrl: FEED.homePageUrl,
  cadence: Array.from({ length: 30 }, (_, day) => (day === 29 ? 1 : 0)),
  today: TODAY,
  lastItemDate: TODAY,
  items: [{ title: 'First light', date: TODAY }],
  subscribed: false,
  ...overrides,
})

export const feedItemRow = (overrides: Partial<FeedItemRow> = {}): FeedItemRow => ({
  feedItemId: 3,
  title: 'First light',
  link: 'https://journal.example/first-light',
  publishedAt: '2026-08-08T07:15:00.000Z',
  firstSeenAt: '2026-08-08T09:00:00.000Z',
  date: TODAY,
  displayTime: '07:15',
  summary: 'A clear morning over the valley.',
  summaryRepeatsFeedContent: false,
  saved: false,
  ...overrides,
})

export const feedDetail = (overrides: Partial<FeedDetail> = {}): FeedDetail => ({
  ...FEED,
  reportedTitle: FEED.title,
  customTitle: null,
  reportedDescription: null,
  customDescription: null,
  availability: availability(),
  schedule: { pollingIntervalMinutes: 120, nextPollAt: '2026-08-08T11:00:00.000Z' },
  subscribedDate: day('2026-08-01'),
  cadence: [],
  ...overrides,
})

export const feedItems = (overrides: Partial<FeedItems> = {}): FeedItems => ({
  items: [feedItemRow()],
  nextFrom: null,
  ...overrides,
})

export const digestItem = (overrides: Partial<DigestItem> = {}): DigestItem => ({
  feedItemId: 3,
  title: 'First light',
  feedId: FEED.feedId,
  feedTitle: FEED.title,
  link: 'https://journal.example/first-light',
  publishedAt: '2026-08-08T07:15:00.000Z',
  displayTime: '07:15',
  imageUrl: null,
  summary: null,
  summaryRepeatsFeedContent: false,
  firstSeenAt: '2026-08-08T09:00:00.000Z',
  saved: false,
  ...overrides,
})

export const digestGroup = (overrides: Partial<DigestGroup> = {}): DigestGroup => ({
  date: TODAY,
  items: [digestItem()],
  ...overrides,
})

export const digest = (overrides: Partial<Digest> = {}): Digest => ({
  today: TODAY,
  groups: [digestGroup()],
  nextFrom: null,
  ...overrides,
})

export const storyEntry = (overrides: Partial<StoryEntry> = {}): StoryEntry => ({
  ...digestItem(),
  date: TODAY,
  gist: null,
  alsoIn: [],
  ...overrides,
})

export type Arranged = Extract<Stories, { kind: 'arranged' }>

export const arranged = (overrides: Partial<Arranged> = {}): Arranged => ({
  kind: 'arranged',
  today: TODAY,
  model: 'google/gemini-helium',
  sortedAt: { date: TODAY, displayTime: '16:50' },
  failure: null,
  overview: null,
  developing: [],
  standouts: [],
  notYetSorted: [],
  topics: [],
  ...overrides,
})

export const readerItem = (overrides: Partial<ReaderItem> = {}): ReaderItem => ({
  feedItemId: 3,
  title: 'First light',
  feedId: FEED.feedId,
  feedTitle: FEED.title,
  link: 'https://journal.example/first-light',
  discussionUrl: null,
  publishedAt: '2026-08-08T07:15:00.000Z',
  firstSeenAt: '2026-08-08T09:00:00.000Z',
  date: TODAY,
  displayTime: '07:15',
  today: TODAY,
  summary: 'A clear morning over the valley.',
  summaryRepeatsFeedContent: false,
  saved: false,
  readingSource: 'original-webpage',
  feedContent: null,
  nextInDigest: null,
  ...overrides,
})

export const readerArticle = (overrides: Partial<ReaderArticle> = {}): ReaderArticle => ({
  feedItemId: 3,
  markdown: 'The valley turns from grey to gold.',
  readingTimeMinutes: 1,
  ...overrides,
})

export const libraryItem = (overrides: Partial<LibraryItem> = {}): LibraryItem => ({
  feedItemId: 3,
  title: 'First light',
  feedId: FEED.feedId,
  feedTitle: FEED.title,
  subscribed: true,
  link: 'https://journal.example/first-light',
  publishedAt: '2026-08-08T07:15:00.000Z',
  firstSeenAt: '2026-08-08T09:00:00.000Z',
  date: TODAY,
  displayTime: '07:15',
  summary: 'A clear morning over the valley.',
  summaryRepeatsFeedContent: false,
  savedAt: '2026-08-08T09:05:00.000Z',
  savedDate: TODAY,
  ...overrides,
})

export const library = (overrides: Partial<Library> = {}): Library => {
  const items = overrides.items ?? [
    libraryItem(),
    libraryItem({
      feedItemId: 1,
      title: 'A June letter',
      feedId: 2,
      feedTitle: 'The Slow Press',
      link: null,
      publishedAt: '2026-06-03T12:00:00.000Z',
      firstSeenAt: '2026-06-03T13:00:00.000Z',
      date: day('2026-06-03'),
      displayTime: '12:00',
      summary: null,
      savedAt: '2026-07-28T08:00:00.000Z',
      savedDate: day('2026-07-28'),
    }),
  ]
  return { today: TODAY, total: items.length, nextCursor: null, ...overrides, items }
}

export const searchResult = (overrides: Partial<SearchResult> = {}): SearchResult => ({
  feedItemId: 3,
  title: { text: 'First light', matches: [] },
  feedId: FEED.feedId,
  feedTitle: FEED.title,
  publishedAt: '2026-08-08T07:15:00.000Z',
  firstSeenAt: '2026-08-08T09:00:00.000Z',
  date: TODAY,
  displayTime: '07:15',
  summary: 'A clear morning over the valley.',
  summaryRepeatsFeedContent: false,
  saved: false,
  snippet: null,
  ...overrides,
})
