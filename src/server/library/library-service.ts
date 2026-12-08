import { and, asc, count, desc, eq, gt, lt, or } from 'drizzle-orm'
import {
  LIBRARY_PAGE_SIZE,
  type Library,
  type LibraryItem,
  type LibraryMembership,
  type LibraryOrder,
  UNTITLED_FEED_ITEM_TITLE,
} from '../../shared/api.js'
import type { Clock } from '../clock.js'
import { dateKey } from '../calendar.js'
import { displayTimeOf } from '../persistence/feed-item-chronology.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import { effectiveFeedTitle, feedItems, feeds, libraryItems, subscriptions } from '../persistence/schema.js'
import { encodeLibraryCursor, type LibraryCursor } from './library-cursor.js'

export class LibraryService {
  readonly #db: DrizzleDatabase
  readonly #clock: Clock
  readonly #settings: InstallationSettingsStore

  constructor(options: { db: DrizzleDatabase; clock: Clock; settings: InstallationSettingsStore }) {
    this.#db = options.db
    this.#clock = options.clock
    this.#settings = options.settings
  }

  save(feedItemId: number): LibraryMembership | undefined {
    const exists = this.#db
      .select({ id: feedItems.id })
      .from(feedItems)
      .where(eq(feedItems.id, feedItemId))
      .limit(1)
      .all()[0]
    if (!exists) return undefined

    this.#db
      .insert(libraryItems)
      .values({ feedItemId, savedAt: this.#clock.now().toISOString() })
      .onConflictDoNothing()
      .run()
    return this.#membership(feedItemId)
  }

  unsave(feedItemId: number): LibraryMembership {
    this.#db.delete(libraryItems).where(eq(libraryItems.feedItemId, feedItemId)).run()
    return { feedItemId, saved: false, savedAt: null }
  }

  list(order: LibraryOrder, cursor?: LibraryCursor): Library {
    const timezone = this.#settings.effectiveTimezone()
    const now = this.#clock.now()
    const direction = order === 'oldest' ? asc : desc
    const beyond = order === 'oldest' ? gt : lt

    const fetched = this.#db
      .select({
        feedItemId: feedItems.id,
        title: feedItems.title,
        feedId: feeds.id,
        feedTitle: effectiveFeedTitle,
        link: feedItems.link,
        publishedAt: feedItems.publishedAt,
        firstSeenAt: feedItems.firstSeenAt,
        chronologyAt: feedItems.chronologyAt,
        summary: feedItems.summary,
        summaryRepeatsFeedContent: feedItems.summaryRepeatsFeedContent,
        savedAt: libraryItems.savedAt,
        subscribedFeedId: subscriptions.feedId,
      })
      .from(libraryItems)
      .innerJoin(feedItems, eq(feedItems.id, libraryItems.feedItemId))
      .innerJoin(feeds, eq(feeds.id, feedItems.feedId))
      .leftJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
      .where(
        cursor &&
          or(
            beyond(libraryItems.savedAt, cursor.savedAt),
            and(eq(libraryItems.savedAt, cursor.savedAt), beyond(feedItems.id, cursor.feedItemId)),
          ),
      )
      .orderBy(direction(libraryItems.savedAt), direction(feedItems.id))
      .limit(LIBRARY_PAGE_SIZE + 1)
      .all()

    const rows = fetched.slice(0, LIBRARY_PAGE_SIZE)
    const last = rows.at(-1)

    const items: LibraryItem[] = rows.map((row) => ({
      feedItemId: row.feedItemId,
      title: row.title ?? UNTITLED_FEED_ITEM_TITLE,
      feedId: row.feedId,
      feedTitle: row.feedTitle,
      subscribed: row.subscribedFeedId !== null,
      link: row.link,
      publishedAt: row.publishedAt,
      firstSeenAt: row.firstSeenAt,
      date: dateKey(new Date(row.chronologyAt), timezone),
      displayTime: displayTimeOf(row, timezone),
      summary: row.summary,
      summaryRepeatsFeedContent: row.summaryRepeatsFeedContent === 1,
      savedAt: row.savedAt,
      savedDate: dateKey(new Date(row.savedAt), timezone),
    }))

    return {
      today: dateKey(now, timezone),
      total: this.#db.select({ total: count() }).from(libraryItems).get()?.total ?? 0,
      items,
      nextCursor:
        fetched.length > LIBRARY_PAGE_SIZE && last
          ? encodeLibraryCursor({ savedAt: last.savedAt, feedItemId: last.feedItemId })
          : null,
    }
  }

  #membership(feedItemId: number): LibraryMembership {
    const row = this.#db
      .select({ savedAt: libraryItems.savedAt })
      .from(libraryItems)
      .where(eq(libraryItems.feedItemId, feedItemId))
      .limit(1)
      .all()[0]
    return row ? { feedItemId, saved: true, savedAt: row.savedAt } : { feedItemId, saved: false, savedAt: null }
  }
}
