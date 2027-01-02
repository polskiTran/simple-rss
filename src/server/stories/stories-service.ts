import { asc, eq, inArray } from 'drizzle-orm'
import type { DevelopingStory, Standout, Stories, StoriesMoment, Story, StoryEntry, Topic } from '../../shared/api.js'
import { dateKey, dayKeysIn, timeLabel } from '../calendar.js'
import type { Clock } from '../clock.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { digestItemOf, newestDigestRows } from '../persistence/digest-item.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import {
  developingStories,
  developingStoryItems,
  effectiveFeedTitle,
  feedItems,
  feeds,
  storyStandouts,
  subscriptions,
} from '../persistence/schema.js'
import { resolveBriefing } from './arrangement.js'
import type { ModelAccessService } from './model-access.js'
import type { SortingState } from './sorting-state.js'
import { readWindow, type Placement, type WindowEntry } from './window.js'

export interface StoriesServiceOptions {
  readonly db: DrizzleDatabase
  readonly clock: Clock
  readonly settings: InstallationSettingsStore
  readonly modelAccess: Pick<ModelAccessService, 'held'>
  readonly state: SortingState
}

interface ShownEntry {
  readonly entry: StoryEntry
  readonly publisher: string
  readonly placement: Placement | null
}

type PlacedEntry = ShownEntry & { readonly placement: Placement }

export class StoriesService {
  readonly #db: DrizzleDatabase
  readonly #clock: Clock
  readonly #settings: InstallationSettingsStore
  readonly #modelAccess: Pick<ModelAccessService, 'held'>
  readonly #state: SortingState

  constructor(options: StoriesServiceOptions) {
    this.#db = options.db
    this.#clock = options.clock
    this.#settings = options.settings
    this.#modelAccess = options.modelAccess
    this.#state = options.state
  }

  open(): Stories {
    this.#state.opened(this.#clock.now())
    return this.read()
  }

  read(): Stories {
    const access = this.#modelAccess.held()
    if (!access) return { kind: 'unconfigured' }

    const now = this.#clock.now()
    const timezone = this.#settings.effectiveTimezone()
    const { arrangedAt, overview } = this.#state.read()
    const failure = this.#state.failure(now)
    const newestFirst = this.#shown(readWindow(this.#db, now), timezone)
    const placed = newestFirst.filter(isPlaced)
    const byId = new Map(newestFirst.map(({ entry }) => [entry.feedItemId, entry]))
    return {
      kind: 'arranged',
      today: dateKey(now, timezone),
      model: access.model,
      sortedAt: arrangedAt === null ? null : momentOf(new Date(arrangedAt), timezone),
      failure: failure && {
        reason: failure.reason,
        retryAfter: failure.retryAfter && momentOf(failure.retryAfter, timezone),
      },
      overview: placed.length > 0 ? overview : null,
      developing: this.#developingOf(byId),
      standouts: this.#standoutsOf(byId),
      notYetSorted: newestFirst.filter(({ placement }) => placement === null).map(({ entry }) => entry),
      topics: topicsOf(placed),
    }
  }

  #developingOf(byId: ReadonlyMap<number, StoryEntry>): DevelopingStory[] {
    if (byId.size === 0) return []
    const clusters = this.#db
      .select({ id: developingStories.id, sentence: developingStories.sentence })
      .from(developingStories)
      .orderBy(asc(developingStories.position), asc(developingStories.id))
      .all()
    if (clusters.length === 0) return []

    const links = this.#db
      .select({
        developingId: developingStoryItems.developingStoryId,
        feedItemId: developingStoryItems.feedItemId,
      })
      .from(developingStoryItems)
      .where(inArray(developingStoryItems.feedItemId, [...byId.keys()]))
      .all()
    const order = new Map([...byId.keys()].reverse().map((id, index) => [id, index]))
    const entriesByCluster = Map.groupBy(links, ({ developingId }) => developingId)

    return clusters.flatMap(({ id, sentence }) => {
      const members = (entriesByCluster.get(id) ?? [])
        .map(({ feedItemId }) => byId.get(feedItemId))
        .filter((entry): entry is StoryEntry => entry !== undefined)
        .sort((a, b) => (order.get(a.feedItemId) ?? 0) - (order.get(b.feedItemId) ?? 0))
      return members.length >= 2 ? [{ developingId: id, sentence, entries: members }] : []
    })
  }

  #standoutsOf(byId: ReadonlyMap<number, StoryEntry>): Standout[] {
    if (byId.size === 0) return []
    return this.#db
      .select({ feedItemId: storyStandouts.feedItemId, note: storyStandouts.note })
      .from(storyStandouts)
      .where(inArray(storyStandouts.feedItemId, [...byId.keys()]))
      .orderBy(asc(storyStandouts.position))
      .all()
      .flatMap(({ feedItemId, note }) => {
        const entry = byId.get(feedItemId)
        return entry ? [{ entry, note }] : []
      })
  }

  #shown(window: readonly WindowEntry[], timezone: string): ShownEntry[] {
    if (window.length === 0) return []
    const dayOf = dayKeysIn(timezone)
    const leaders = window.map(({ leader }) => leader.id)
    const items = new Map(
      newestDigestRows(this.#db, inArray(feedItems.id, leaders))
        .all()
        .map((row) => [row.feedItemId, digestItemOf(row, timezone)]),
    )
    const feedById = new Map(
      this.#db
        .select({ feedId: feeds.id, feedTitle: effectiveFeedTitle, publisher: feeds.domain })
        .from(feeds)
        .innerJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
        .all()
        .map((feed) => [feed.feedId, feed]),
    )
    return window.flatMap(({ leader, copies, publisher, gist, placement }) => {
      const item = items.get(leader.id)
      if (!item) return []
      const alsoIn = [...new Set(copies.map(({ feedId }) => feedId))]
        .flatMap((feedId) => feedById.get(feedId) ?? [])
        .filter((feed) => feed.publisher !== publisher)
        .map(({ feedId, feedTitle }) => ({ feedId, feedTitle }))
      return [{ entry: { ...item, date: dayOf(leader.chronologyAt), gist, alsoIn }, publisher, placement }]
    })
  }
}

function momentOf(at: Date, timezone: string): StoriesMoment {
  return { date: dateKey(at, timezone), displayTime: timeLabel(at, timezone) }
}

function isPlaced(shown: ShownEntry): shown is PlacedEntry {
  return shown.placement !== null
}

function topicsOf(newestFirst: readonly PlacedEntry[]): Topic[] {
  return [...Map.groupBy(newestFirst, ({ placement }) => placement.topicId)]
    .sort(([a], [b]) => a - b)
    .flatMap(([topicId, inTopic]) => {
      const [first] = inTopic
      if (!first) return []
      const feedTitleByItemId = new Map(inTopic.map(({ entry }) => [entry.feedItemId, entry.feedTitle]))
      const stories = [...Map.groupBy(inTopic, ({ placement }) => placement.storyId).values()].flatMap(storyOf)
      return [
        {
          topicId,
          name: first.placement.topicName,
          briefing: resolveBriefing(first.placement.topicBriefing, feedTitleByItemId),
          stories,
        },
      ]
    })
}

function storyOf(newestFirst: readonly PlacedEntry[]): Story[] {
  const oldestFirst = newestFirst.toReversed()
  const [first] = oldestFirst
  if (!first) return []
  const publishers = [...new Set(oldestFirst.map(({ publisher }) => publisher))]
  return [
    {
      storyId: first.placement.storyId,
      sentence: oldestFirst.length < 2 ? null : first.placement.sentence,
      publishers,
      entries: oldestFirst.map(({ entry }) => entry),
    },
  ]
}
