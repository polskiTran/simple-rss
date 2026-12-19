import { statSync } from 'node:fs'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { judgeStoredSummaries } from '../../../src/server/ingestion/summary-repeats.js'
import { openDatabase } from '../../../src/server/persistence/database.js'
import { applyMigrations } from '../../../src/server/persistence/migrations.js'
import { digestSchema } from '../../../src/shared/api.js'
import { claimedDevice } from '../../support/device.js'
import { startTestService } from '../../support/service-harness.js'
import { makeTempDataDir } from '../../support/temp-dir.js'

const FEED_URL = 'https://journal.example/feed'
const PUBLISHED = 'Sat, 08 Aug 2026 07:15:00 GMT'

const FEED = `<?xml version="1.0"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
  <title>Field Notes</title><link>https://journal.example/</link>
  <item><guid>excerpt</guid><title>Only an excerpt</title><pubDate>${PUBLISHED}</pubDate>
    <description>The valley turns from grey to gold in about twenty minutes, and the birds start before the light does.</description>
  </item>
  <item><guid>dek</guid><title>With a subtitle</title><pubDate>${PUBLISHED}</pubDate>
    <description>Why the birds start early.</description>
    <content:encoded><![CDATA[<p>The valley turns from grey to gold in about twenty minutes.</p>]]></content:encoded>
  </item>
</channel></rss>`

describe('a summary judged against its Feed Content', () => {
  it('marks a repeated summary on the Digest row, for new Feed Items and ones stored before the judgement', async () => {
    const service = await startTestService()
    service.upstream.stub(FEED_URL, { headers: { 'content-type': 'application/rss+xml' }, body: FEED })
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions', { url: FEED_URL })).status).toBe(201)

    const repeats = async () => {
      const digest = digestSchema.parse(await (await user.get('/api/digest')).json())
      const items = digest.groups.flatMap((group) => group.items)
      return Object.fromEntries(items.map((item) => [item.title, item.summaryRepeatsFeedContent]))
    }
    expect(await repeats()).toEqual({ 'Only an excerpt': true, 'With a subtitle': false })

    service.database.run(sql`UPDATE feed_items SET summary_repeats_feed_content = NULL`)
    await service.restart()

    expect(await repeats()).toEqual({ 'Only an excerpt': true, 'With a subtitle': false })
  })

  it('uses the partial index to locate unjudged Feed Items, backfills in batches, and truncates the WAL', async () => {
    const dataDir = await makeTempDataDir()
    const dbPath = join(dataDir, 'simple-rss.db')
    const db = openDatabase(dbPath)
    try {
      applyMigrations(db)
      const now = '2026-08-08T07:15:00.000Z'
      db.$client
        .prepare(
          `INSERT INTO feeds (id, entered_url, resolved_url, title, domain, created_at, updated_at)
           VALUES (1, ?, ?, 'Field Notes', 'journal.example', ?, ?)`,
        )
        .run(FEED_URL, FEED_URL, now, now)

      const insert = db.$client.prepare(
        `INSERT INTO feed_items
          (feed_id, dedupe_key, identity_kind, title, summary, feed_content_markdown, feed_content_truncated, first_seen_at, last_observed_at)
         VALUES (1, ?, 'guid', ?, ?, ?, 0, ?, ?)`,
      )
      const opening = 'The valley turns from grey to gold in about twenty minutes and the birds start early.'
      const rows: Array<[string, string, string | null, string | null]> = [
        ['repeat-1', 'Repeat 1', opening, `${opening}\n\n${'Rest of the article. '.repeat(300)}`],
        ['repeat-2', 'Repeat 2', opening, `**${opening}**`],
        ['distinct-1', 'Distinct 1', 'A separate dek about dawn.', opening],
        ['no-content', 'No content', opening, null],
        ['no-summary', 'No summary', null, opening],
      ]
      for (const [key, title, summary, markdown] of rows) {
        insert.run(key, title, summary, markdown, now, now)
      }

      const plan = db.all<{ detail: string }>(
        sql`EXPLAIN QUERY PLAN
          SELECT id, summary, substr(feed_content_markdown, 1, 4096)
          FROM feed_items
          WHERE summary_repeats_feed_content IS NULL
          ORDER BY id
          LIMIT 250`,
      )
      expect(plan.map((step) => step.detail).join('\n')).toContain('feed_items_unjudged_summary')

      expect(judgeStoredSummaries(db, 2)).toBe(5)
      expect(judgeStoredSummaries(db, 2)).toBe(0)
      expect(statSync(`${dbPath}-wal`).size).toBe(0)

      const judged = db.all<{ dedupe_key: string; summary_repeats_feed_content: number | null }>(
        sql`SELECT dedupe_key, summary_repeats_feed_content FROM feed_items ORDER BY id`,
      )
      expect(judged).toEqual([
        { dedupe_key: 'repeat-1', summary_repeats_feed_content: 1 },
        { dedupe_key: 'repeat-2', summary_repeats_feed_content: 1 },
        { dedupe_key: 'distinct-1', summary_repeats_feed_content: 0 },
        { dedupe_key: 'no-content', summary_repeats_feed_content: 0 },
        { dedupe_key: 'no-summary', summary_repeats_feed_content: 0 },
      ])
    } finally {
      db.$client.close()
    }
  })
})
