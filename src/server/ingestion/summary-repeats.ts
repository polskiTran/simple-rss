import { asc, eq, isNull, sql } from 'drizzle-orm'
import { readerMarkdownText } from '../markdown/markdown-policy.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { feedItems } from '../persistence/schema.js'

const SHARED_OPENING_CHARACTERS = 60
const OPENING_MARKDOWN_CHARACTERS = 4096
const OPENING_PLAIN_TEXT_CHARACTERS = 4096
const DEFAULT_BATCH_SIZE = 250

export function summaryRepeatsPlainText(summary: string | null, feedContentPlainText: string | null): boolean {
  if (!summary || !feedContentPlainText) return false
  const told = comparable(summary).slice(0, SHARED_OPENING_CHARACTERS)
  const opening = comparable(feedContentPlainText.slice(0, OPENING_PLAIN_TEXT_CHARACTERS))
  return told.length > 0 && opening.startsWith(told)
}

export function summaryRepeatsFeedContent(summary: string | null, feedContentMarkdown: string | null): boolean {
  if (!summary || !feedContentMarkdown) return false
  return summaryRepeatsPlainText(summary, readerMarkdownText(feedContentMarkdown.slice(0, OPENING_MARKDOWN_CHARACTERS)))
}

function comparable(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

export function judgeStoredSummaries(db: DrizzleDatabase, batchSize = DEFAULT_BATCH_SIZE): number {
  let judged = 0
  for (;;) {
    const batch = db
      .select({
        id: feedItems.id,
        summary: feedItems.summary,
        markdown: sql<string | null>`substr(${feedItems.feedContentMarkdown}, 1, ${OPENING_MARKDOWN_CHARACTERS})`,
      })
      .from(feedItems)
      .where(isNull(feedItems.summaryRepeatsFeedContent))
      .orderBy(asc(feedItems.id))
      .limit(batchSize)
      .all()
    if (batch.length === 0) break
    db.transaction((tx) => {
      for (const { id, summary, markdown } of batch) {
        tx.update(feedItems)
          .set({ summaryRepeatsFeedContent: summaryRepeatsFeedContent(summary, markdown) ? 1 : 0 })
          .where(eq(feedItems.id, id))
          .run()
      }
    })
    judged += batch.length
  }
  if (judged > 0) db.$client.pragma('wal_checkpoint(TRUNCATE)')
  return judged
}
