import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { digestSchema } from '../../../src/shared/api.js'
import { claimedDevice } from '../../support/device.js'
import { startTestService } from '../../support/service-harness.js'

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
})
