import { eq, inArray } from 'drizzle-orm'
import type { Stories, Story, StoryEntry, Topic } from '../../shared/api.js'
import { dateKey, dayKeysIn, timeLabel } from '../calendar.js'
import type { Clock } from '../clock.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { digestItemOf, newestDigestRows } from '../persistence/digest-item.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import { effectiveFeedTitle, feedItems, feeds, subscriptions } from '../persistence/schema.js'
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
    const { arrangedAt, accountFailure, sortFailure } = this.#state.read()
    const newestFirst = this.#shown(readWindow(this.#db, now), timezone)
    return {
      kind: 'arranged',
      today: dateKey(now, timezone),
      model: access.model,
      sortedAt: arrangedAt === null ? null : sortedAt(new Date(arrangedAt), timezone),
      failure: accountFailure ?? sortFailure,
      notYetSorted: newestFirst.filter(({ placement }) => placement === null).map(({ entry }) => entry),
      topics: topicsOf(newestFirst.filter(isPlaced)),
    }
  }

  #shown(window: readonly WindowEntry[], timezone: string): ShownEntry[] {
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

function sortedAt(at: Date, timezone: string) {
  return { instant: at.toISOString(), date: dateKey(at, timezone), displayTime: timeLabel(at, timezone) }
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
      const stories = [...Map.groupBy(inTopic, ({ placement }) => placement.storyId).values()].flatMap(storyOf)
      return [{ topicId, name: first.placement.topicName, stories }]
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
      sentence: publishers.length < 2 ? null : first.placement.sentence,
      publishers,
      entries: oldestFirst.map(({ entry }) => entry),
    },
  ]
}
