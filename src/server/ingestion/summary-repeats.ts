import { eq, isNull } from 'drizzle-orm'
import { readerMarkdownText } from '../markdown/markdown-policy.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { feedItems } from '../persistence/schema.js'

const SHARED_OPENING_CHARACTERS = 60
const OPENING_MARKDOWN_CHARACTERS = 4096

export function summaryRepeatsFeedContent(summary: string | null, feedContentMarkdown: string | null): boolean {
  if (!summary || !feedContentMarkdown) return false
  const told = comparable(summary).slice(0, SHARED_OPENING_CHARACTERS)
  const opening = comparable(readerMarkdownText(feedContentMarkdown.slice(0, OPENING_MARKDOWN_CHARACTERS)))
  return told.length > 0 && opening.startsWith(told)
}

function comparable(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

export function judgeStoredSummaries(db: DrizzleDatabase): number {
  const unjudged = db
    .select({ id: feedItems.id, summary: feedItems.summary, markdown: feedItems.feedContentMarkdown })
    .from(feedItems)
    .where(isNull(feedItems.summaryRepeatsFeedContent))
    .all()
  db.transaction((tx) => {
    for (const { id, summary, markdown } of unjudged) {
      tx.update(feedItems)
        .set({ summaryRepeatsFeedContent: summaryRepeatsFeedContent(summary, markdown) ? 1 : 0 })
        .where(eq(feedItems.id, id))
        .run()
    }
  })
  return unjudged.length
}
