import { describe, expect, it, vi } from 'vitest'
import { digestSchema } from '../../../src/shared/api.js'
import { MAX_OPML_FEEDS } from '../../../src/server/subscriptions/opml.js'
import { Device, claimedDevice } from '../../support/device.js'
import { startTestService, type TestService } from '../../support/service-harness.js'

const RSS_URL = 'https://journal.example/feed'
const ATOM_URL = 'https://atom.example/feed.xml'

const RSS = `<?xml version="1.0"?>
  <rss version="2.0"><channel><title>Field Notes</title>
    <item><guid>entry-1</guid><title>First light</title><pubDate>Fri, 08 Aug 2026 07:15:00 GMT</pubDate></item>
  </channel></rss>`

const ATOM = `<?xml version="1.0"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title>Atom Letters</title>
    <entry><id>tag:atom.example,2026:one</id><title>One letter</title><published>2026-08-08T06:00:00Z</published></entry>
  </feed>`

function opmlListing(urls: readonly string[]): string {
  const outlines = urls.map((url) => `<outline type="rss" xmlUrl="${url}"/>`).join('')
  return `<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><body>${outlines}</body></opml>`
}

function stubHealthyFeeds(service: TestService): void {
  service.upstream
    .stub(RSS_URL, { headers: { 'content-type': 'application/rss+xml' }, body: RSS })
    .stub(ATOM_URL, { headers: { 'content-type': 'application/atom+xml' }, body: ATOM })
}

describe('OPML import', () => {
  it('records every usable Feed without waiting on any of them answering', async () => {
    const service = await startTestService()
    service.upstream.stub(RSS_URL, { headers: { 'content-type': 'application/rss+xml' }, body: RSS })
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions', { url: RSS_URL })).status).toBe(201)

    const imported = await user.post('/api/subscriptions/import', {
      opml: opmlListing([RSS_URL, ATOM_URL, 'https://down.example/feed', 'not a url']),
    })

    expect(imported.status).toBe(200)
    expect(await imported.json()).toEqual({
      added: 2,
      alreadySubscribed: 1,
      unusable: ['not a url'],
    })

    const feeds = await (await user.get('/api/feeds')).json()
    expect(feeds.subscriptions).toHaveLength(3)
  })

  it('names imported Subscriptions from the OPML until their first retrieval answers', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    const opml =
      '<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><body>' +
      `<outline type="rss" title="Field Notes (from OPML)" xmlUrl="${RSS_URL}"/>` +
      `<outline type="rss" xmlUrl="${ATOM_URL}"/>` +
      '</body></opml>'
    expect((await user.post('/api/subscriptions/import', { opml })).status).toBe(200)

    const feeds = await (await user.get('/api/feeds')).json()
    expect(
      feeds.subscriptions.map((subscription: { title: string; availability: { state: string } }) => [
        subscription.title,
        subscription.availability.state,
      ]),
    ).toEqual([
      ['Field Notes (from OPML)', 'unchecked'],
      ['atom.example', 'unchecked'],
    ])
  })

  it('lets the scheduler make the first retrievals, which correct titles and fill the Digest', async () => {
    const service = await startTestService()
    stubHealthyFeeds(service)
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL, ATOM_URL]) })).status).toBe(200)

    await service.wakeScheduler()

    const feeds = await (await user.get('/api/feeds')).json()
    expect(
      feeds.subscriptions.map((subscription: { title: string; availability: { state: string } }) => [
        subscription.title,
        subscription.availability.state,
      ]),
    ).toEqual([
      ['Atom Letters', 'available'],
      ['Field Notes', 'available'],
    ])
    const digest = digestSchema.parse(await (await user.get('/api/digest')).json())
    expect(digest.groups.map(({ date, items }) => [date, items.length])).toEqual([['2026-08-08', 2]])
  })

  it('drains a bulk import in one wake even when it overflows the batch', async () => {
    const service = await startTestService({ scheduling: { batchLimit: 1 } })
    stubHealthyFeeds(service)
    const third = 'https://third.example/feed'
    service.upstream.stub(third, { headers: { 'content-type': 'application/rss+xml' }, body: RSS })
    const user = await claimedDevice(service)
    expect(
      (await user.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL, ATOM_URL, third]) })).status,
    ).toBe(200)

    await service.wakeScheduler()

    const feeds = await (await user.get('/api/feeds')).json()
    expect(
      feeds.subscriptions.every(
        (subscription: { availability: { state: string } }) => subscription.availability.state === 'available',
      ),
    ).toBe(true)
  })

  it('nudges the scheduler, so the first retrievals land without waiting for a wake', async () => {
    const service = await startTestService({ scheduling: { nudges: true } })
    stubHealthyFeeds(service)
    const user = await claimedDevice(service)

    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL]) })).status).toBe(200)

    await vi.waitFor(async () => {
      const feeds = await (await user.get('/api/feeds')).json()
      expect(feeds.subscriptions[0]).toMatchObject({
        title: 'Field Notes',
        availability: expect.objectContaining({ state: 'available' }),
      })
    })
  })

  it('quietly merges an imported Feed whose first retrieval reveals an already-subscribed Feed', async () => {
    const service = await startTestService()
    const alias = 'https://alias.example/feed'
    stubHealthyFeeds(service)
    service.upstream.stub(alias, { status: 301, headers: { location: RSS_URL, 'content-type': 'text/plain' } })
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions', { url: RSS_URL })).status).toBe(201)

    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([alias]) })).status).toBe(200)
    await service.wakeScheduler()

    const feeds = await (await user.get('/api/feeds')).json()
    expect(feeds.subscriptions).toHaveLength(1)
    expect(feeds.subscriptions[0]).toMatchObject({
      title: 'Field Notes',
      availability: expect.objectContaining({ state: 'available' }),
    })
    expect(await (await user.post('/api/subscriptions/import', { opml: opmlListing([alias]) })).json()).toMatchObject({
      alreadySubscribed: 1,
    })
    expect(service.logs).toContainEqual(
      expect.objectContaining({ message: 'subscriptions.feeds_merged', feedId: 2, intoFeedId: 1 }),
    )
  })

  it('keeps an imported Feed that never answers, unchecked turning unavailable, never an error', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    const nowhere = 'https://nowhere.example/feed'

    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([nowhere]) })).status).toBe(200)

    await service.wakeScheduler()
    let feeds = await (await user.get('/api/feeds')).json()
    expect(feeds.subscriptions[0].availability).toMatchObject({
      state: 'unchecked',
      consecutiveFailures: 1,
      category: 'unreachable',
    })

    for (let failures = 2; failures <= 3; failures += 1) {
      service.clock.advance(24 * 60 * 60 * 1_000)
      await service.wakeScheduler()
    }
    feeds = await (await user.get('/api/feeds')).json()
    expect(feeds.subscriptions[0].availability).toMatchObject({
      state: 'unavailable',
      consecutiveFailures: 3,
      lastSuccessDate: null,
    })
  })

  it('keeps an imported Subscription whose first persistence failed, and retries it a Polling Interval later', async () => {
    const service = await startTestService()
    stubHealthyFeeds(service)
    service.database.$client.exec(`
      CREATE TRIGGER reject_feed_item
      BEFORE INSERT ON feed_items
      BEGIN
        SELECT RAISE(ABORT, 'fixture failure');
      END;
    `)
    const user = await claimedDevice(service)

    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL]) })).status).toBe(200)
    await service.wakeScheduler()

    expect(await (await user.get('/api/digest')).json()).toMatchObject({ groups: [] })
    service.database.$client.exec('DROP TRIGGER reject_feed_item')
    service.clock.advance(60_000)
    await service.wakeScheduler()
    expect(await (await user.get('/api/digest')).json()).toMatchObject({ groups: [] })
    service.clock.advance(3 * 60 * 60_000)
    await service.wakeScheduler()

    expect(await (await user.get('/api/digest')).json()).toMatchObject({
      groups: [{ items: [{ title: 'First light' }] }],
    })
    const feeds = await (await user.get('/api/feeds')).json()
    expect(feeds.subscriptions[0].availability).toMatchObject({ state: 'available' })
  })

  it('gives imported Subscriptions the default 2-hour Polling Interval', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([ATOM_URL]) })).status).toBe(200)

    expect(service.database.$client.prepare('SELECT polling_interval_minutes FROM subscriptions').all()).toEqual([
      { polling_interval_minutes: 120 },
    ])
  })

  it('keeps a repeated import from duplicating Subscriptions or Feed Items', async () => {
    const service = await startTestService()
    stubHealthyFeeds(service)
    const user = await claimedDevice(service)
    const opml = opmlListing([RSS_URL, ATOM_URL])

    const first = await (await user.post('/api/subscriptions/import', { opml })).json()
    expect(first).toEqual({ added: 2, alreadySubscribed: 0, unusable: [] })
    await service.wakeScheduler()

    const second = await (await user.post('/api/subscriptions/import', { opml })).json()
    expect(second).toEqual({ added: 0, alreadySubscribed: 2, unusable: [] })
    await service.wakeScheduler()
    expect(service.database.$client.prepare('SELECT count(*) AS count FROM subscriptions').get()).toEqual({ count: 2 })
    expect(service.database.$client.prepare('SELECT count(*) AS count FROM feed_items').get()).toEqual({ count: 2 })
    expect(service.upstream.requestsTo(RSS_URL)).toHaveLength(1)
    expect(service.upstream.requestsTo(ATOM_URL)).toHaveLength(1)
  })

  it('validates the upload before recording any Subscription', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    const notXml = await user.post('/api/subscriptions/import', { opml: '<opml><body><outline' })
    expect(notXml.status).toBe(422)
    expect(await notXml.json()).toMatchObject({ error: { code: 'malformed_opml' } })

    const notOpml = await user.post('/api/subscriptions/import', { opml: '<rss version="2.0"/>' })
    expect(notOpml.status).toBe(422)
    expect(await notOpml.json()).toMatchObject({ error: { code: 'unsupported_opml' } })

    const urls = Array.from({ length: MAX_OPML_FEEDS + 1 }, (_, index) => `https://feeds.example/${index}`)
    const oversized = await user.post('/api/subscriptions/import', { opml: opmlListing(urls) })
    expect(oversized.status).toBe(413)
    expect(await oversized.json()).toMatchObject({ error: { code: 'too_many_feeds' } })

    const wrongShape = await user.post('/api/subscriptions/import', { file: 'nope' })
    expect(wrongShape.status).toBe(400)

    expect(service.upstream.requests).toHaveLength(0)
    expect(await (await user.get('/api/feeds')).json()).toEqual({ subscriptions: [] })
  })

  it('is closed to anyone but the User', async () => {
    const service = await startTestService()
    await claimedDevice(service)
    const stranger = new Device(service)

    expect((await stranger.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL]) })).status).toBe(401)
    expect((await stranger.get('/api/subscriptions/export')).status).toBe(401)
  })
})

describe('OPML export', () => {
  it('answers with a portable OPML document holding every active Subscription', async () => {
    const service = await startTestService()
    stubHealthyFeeds(service)
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL, ATOM_URL]) })).status).toBe(200)
    await service.wakeScheduler()

    const exported = await user.get('/api/subscriptions/export')

    expect(exported.status).toBe(200)
    expect(exported.headers.get('content-type')).toBe('text/x-opml; charset=utf-8')
    expect(exported.headers.get('content-disposition')).toBe('attachment; filename="subscriptions.opml"')
    expect(exported.headers.get('cache-control')).toBe('no-store')
    const body = await exported.text()
    expect(body).toContain('<opml version="2.0">')
    expect(body).toContain(`<outline type="rss" text="Atom Letters" title="Atom Letters" xmlUrl="${ATOM_URL}"/>`)
    expect(body).toContain(`<outline type="rss" text="Field Notes" title="Field Notes" xmlUrl="${RSS_URL}"/>`)
  })

  it('lists a redirected Feed under the address that answers, not the one the User entered', async () => {
    const service = await startTestService()
    stubHealthyFeeds(service)
    const enteredUrl = 'https://old.example/feed'
    service.upstream.stub(enteredUrl, { status: 301, headers: { location: RSS_URL, 'content-type': 'text/plain' } })
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions', { url: enteredUrl })).status).toBe(201)

    const exported = await (await user.get('/api/subscriptions/export')).text()

    expect(exported).toContain(`xmlUrl="${RSS_URL}"`)
    expect(exported).not.toContain(enteredUrl)
  })

  it('round trips: importing its own export changes nothing', async () => {
    const service = await startTestService()
    stubHealthyFeeds(service)
    const user = await claimedDevice(service)
    expect((await user.post('/api/subscriptions/import', { opml: opmlListing([RSS_URL, ATOM_URL]) })).status).toBe(200)
    await service.wakeScheduler()

    const exported = await (await user.get('/api/subscriptions/export')).text()
    const reimported = await (await user.post('/api/subscriptions/import', { opml: exported })).json()

    expect(reimported).toEqual({ added: 0, alreadySubscribed: 2, unusable: [] })
    expect(service.database.$client.prepare('SELECT count(*) AS count FROM subscriptions').get()).toEqual({ count: 2 })
  })
})
