import { and, count, eq, lt, or } from 'drizzle-orm'
import type { Digest, DigestCalendar, DigestStart, DigestGroup, DigestItem } from '../../shared/api.js'
import type { Clock } from '../clock.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { digestItemOf, newestDigestRows } from '../persistence/digest-item.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import { feedItems, subscriptions } from '../persistence/schema.js'
import { dailyCounts, gridDayKeys } from './cadence-window.js'
import { dateKey, dayKeysIn } from '../calendar.js'
import { wholeDayPage } from './whole-day-page.js'

export class DigestService {
  readonly #db: DrizzleDatabase
  readonly #clock: Clock
  readonly #settings: InstallationSettingsStore

  constructor(options: { db: DrizzleDatabase; clock: Clock; settings: InstallationSettingsStore }) {
    this.#db = options.db
    this.#clock = options.clock
    this.#settings = options.settings
  }

  read(start: DigestStart): Digest {
    const timezone = this.#settings.effectiveTimezone()
    const dayOf = dayKeysIn(timezone)
    const { rows: fetched, nextFrom } = wholeDayPage(
      (conditions, limit) => {
        const query = newestDigestRows(this.#db, ...conditions)
        return limit === undefined ? query.all() : query.limit(limit).all()
      },
      start,
      timezone,
    )

    const today = dateKey(this.#clock.now(), timezone)
    const groups = new Map<string, DigestGroup>()
    for (const row of fetched) {
      const date = dayOf(row.chronologyAt)
      let group = groups.get(date)
      if (!group) {
        group = { date, items: [] }
        groups.set(date, group)
      }
      group.items.push(digestItemOf(row, timezone))
    }

    return {
      today,
      groups: [...groups.values()],
      nextFrom,
    }
  }

  calendar(): DigestCalendar {
    const timezone = this.#settings.effectiveTimezone()
    const today = dateKey(this.#clock.now(), timezone)
    const days = gridDayKeys(today)
    const countOn = dailyCounts(this.#db, timezone, days)
    const subscribed = this.#db.select({ count: count() }).from(subscriptions).get()?.count ?? 0
    return { today, days: days.map((date) => ({ date, count: countOn(date) })), subscriptions: subscribed }
  }

  after(feedItemId: number): DigestItem | undefined {
    const current = this.#db
      .select({ chronologyAt: feedItems.chronologyAt })
      .from(feedItems)
      .innerJoin(subscriptions, eq(subscriptions.feedId, feedItems.feedId))
      .where(eq(feedItems.id, feedItemId))
      .limit(1)
      .all()[0]
    if (!current) return undefined

    const { chronologyAt } = current
    const next = newestDigestRows(
      this.#db,
      or(
        lt(feedItems.chronologyAt, chronologyAt),
        and(eq(feedItems.chronologyAt, chronologyAt), lt(feedItems.id, feedItemId)),
      ),
    )
      .limit(1)
      .all()[0]
    return next && digestItemOf(next, this.#settings.effectiveTimezone())
  }
}
