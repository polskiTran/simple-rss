import { eq } from 'drizzle-orm'
import type { DatabaseTransaction } from '../persistence/database.js'
import { feedItemChronologyAt } from '../persistence/feed-item-chronology.js'
import { feedItems, feeds, feedUrlAliases } from '../persistence/schema.js'
import type { NormalizedFeedItem, ParsedFeedDocument } from './feed-document.js'
import { summaryRepeatsFeedContent } from './summary-repeats.js'

function feedWindowItems(parsed: ParsedFeedDocument): NormalizedFeedItem[] {
  return [...new Map(parsed.items.map((item) => [item.dedupeKey, item])).values()]
}

export function feedWindowNewestFirst(parsed: ParsedFeedDocument, firstSeenAt: string) {
  return feedWindowItems(parsed)
    .reverse()
    .map((item) => ({ ...item, chronologyAt: feedItemChronologyAt(item.publishedAt, firstSeenAt) }))
    .sort((left, right) => right.chronologyAt.localeCompare(left.chronologyAt))
}

export function persistFeedWindow(
  tx: DatabaseTransaction,
  options: {
    feedId: number
    parsed: ParsedFeedDocument
    resolvedUrl: string
    validators: { etag: string | null; lastModified: string | null }
    now: string
  },
): void {
  const { feedId, parsed, resolvedUrl, validators, now } = options
  const domain = feedDomain(parsed, resolvedUrl)
  const alias = tx
    .select({ feedId: feedUrlAliases.feedId })
    .from(feedUrlAliases)
    .where(eq(feedUrlAliases.url, resolvedUrl))
    .limit(1)
    .all()[0]
  if (alias && alias.feedId !== feedId) throw new Error('Resolved Feed URL belongs to another Feed')

  tx.insert(feedUrlAliases).values({ url: resolvedUrl, feedId }).onConflictDoNothing().run()
  tx.update(feeds)
    .set({
      title: parsed.title,
      description: parsed.description,
      domain,
      homePageUrl: parsed.homePageUrl,
      resolvedUrl,
      etag: validators.etag,
      lastModified: validators.lastModified,
      updatedAt: now,
    })
    .where(eq(feeds.id, feedId))
    .run()
  for (const item of feedWindowItems(parsed)) {
    const repeats = summaryRepeatsFeedContent(item.summary, item.feedContent?.markdown ?? null) ? 1 : 0
    tx.insert(feedItems)
      .values({
        feedId,
        dedupeKey: item.dedupeKey,
        identityKind: item.identityKind,
        title: item.title,
        link: item.link,
        discussionUrl: item.discussionUrl,
        publishedAt: item.publishedAt,
        imageUrl: item.imageUrl,
        summary: item.summary,
        feedContentMarkdown: item.feedContent?.markdown ?? null,
        feedContentTruncated: item.feedContent?.truncated ? 1 : 0,
        summaryRepeatsFeedContent: repeats,
        firstSeenAt: now,
        lastObservedAt: now,
      })
      .onConflictDoUpdate({
        target: [feedItems.feedId, feedItems.dedupeKey],
        set: {
          title: item.title,
          link: item.link,
          discussionUrl: item.discussionUrl,
          publishedAt: item.publishedAt,
          imageUrl: item.imageUrl,
          summary: item.summary,
          feedContentMarkdown: item.feedContent?.markdown ?? null,
          feedContentTruncated: item.feedContent?.truncated ? 1 : 0,
          summaryRepeatsFeedContent: repeats,
          lastObservedAt: now,
        },
      })
      .run()
  }
}

export function feedDomain(parsed: ParsedFeedDocument, resolvedUrl: string): string {
  return new URL(parsed.homePageUrl ?? resolvedUrl).hostname
}
