import { and, desc, eq, type SQL } from 'drizzle-orm'
import type { DigestItem } from '../../shared/api.js'
import type { DrizzleDatabase } from './database.js'
import { displayTimeOf } from './feed-item-chronology.js'
import { LISTED_ITEM_COLUMNS, listedItemOf, type ListedItemRow } from './listed-item.js'
import { effectiveFeedTitle, feedItems, feeds, subscriptions } from './schema.js'

const DIGEST_ROW_COLUMNS = {
  ...LISTED_ITEM_COLUMNS,
  feedId: feeds.id,
  feedTitle: effectiveFeedTitle,
  link: feedItems.link,
  imageUrl: feedItems.imageUrl,
  summary: feedItems.summary,
}

interface DigestRow extends ListedItemRow {
  readonly feedId: number
  readonly feedTitle: string
  readonly link: string | null
  readonly imageUrl: string | null
  readonly summary: string | null
}

export function newestDigestRows(db: DrizzleDatabase, ...conditions: (SQL | undefined)[]) {
  return db
    .select(DIGEST_ROW_COLUMNS)
    .from(feedItems)
    .innerJoin(feeds, eq(feeds.id, feedItems.feedId))
    .innerJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
    .where(and(...conditions))
    .orderBy(desc(feedItems.chronologyAt), desc(feedItems.id))
}

export function digestItemOf(row: DigestRow, timezone: string): DigestItem {
  return {
    ...listedItemOf(row),
    feedId: row.feedId,
    feedTitle: row.feedTitle,
    link: row.link,
    displayTime: displayTimeOf(row, timezone),
    imageUrl: row.imageUrl === null ? null : `/api/items/${row.feedItemId}/image`,
    summary: row.summary,
  }
}
