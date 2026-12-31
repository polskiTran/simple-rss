import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL } from '../../../src/shared/api.js'
import { Device } from '../../support/device.js'
import { arranging, completion } from '../../support/fake-openrouter.js'
import { feedUrl, HOUR_MS, itemUrl, MODEL_ACCESS_PATH, shapeOf, startStories, titled } from '../../support/stories.js'

type Started = Awaited<ReturnType<typeof startStories>>

async function feedIdOf({ service }: Started, feed: string): Promise<number> {
  const row = service.database.$client
    .prepare<[string], { id: number }>('SELECT id FROM feeds WHERE entered_url = ?')
    .get(feedUrl(feed))
  if (!row) throw new Error(`no Feed for ${feed}`)
  return row.id
}

const linked = (title: string, hoursAgo = 1) =>
  titled([title], hoursAgo).map((item) => ({ ...item, link: itemUrl('shared') }))

describe('GET /api/stories', () => {
  it('needs a session', async () => {
    const { service } = await startStories()
    expect((await new Device(service).get('/api/stories')).status).toBe(401)
  })

  it('is unconfigured without a key', async () => {
    const { user, subscribe } = await startStories()
    await subscribe('journal', titled(['First']))
    await user.delete(MODEL_ACCESS_PATH)

    expect(await (await user.get('/api/stories')).json()).toEqual({ kind: 'unconfigured' })
  })

  it('shows every entry as not yet sorted, newest first, before the first sort', async () => {
    const { subscribe, open } = await startStories()
    await subscribe('journal', [...titled(['Older'], 5), ...titled(['Newest'], 1), ...titled(['Middle'], 3)])

    const stories = await open()

    expect(stories).toMatchObject({ today: '2026-08-08', model: DEFAULT_MODEL, sortedAt: null, failure: null })
    expect(shapeOf(stories)).toEqual({ topics: [], notYetSorted: ['Newest', 'Middle', 'Older'] })
    expect(stories.notYetSorted[0]).toMatchObject({
      title: 'Newest',
      feedTitle: 'journal',
      date: '2026-08-08',
      displayTime: '08:00',
      gist: null,
      alsoIn: [],
      saved: false,
    })
  })

  it('orders Topics as they were created, Stories by their newest entry, and entries oldest first', async () => {
    const { service, openRouter, subscribe, open } = await startStories()
    await subscribe('journal', [
      ...titled(['Eight'], 8),
      ...titled(['Two'], 2),
      ...titled(['Five'], 5),
      ...titled(['Three'], 3),
      ...titled(['One'], 1),
    ])
    openRouter.sorts(
      arranging(
        {
          Rivers: [
            ['Three', 'Five'],
            ['Two', 'Eight'],
          ],
          Maths: [['One']],
        },
        'Grouped together.',
      ),
    )

    await service.wakeStories()

    const stories = await open()
    expect(stories.sortedAt).toEqual({ date: '2026-08-08', displayTime: '09:00' })
    expect(shapeOf(stories)).toEqual({
      topics: [
        [
          'Rivers',
          [
            ['Eight', 'Two'],
            ['Five', 'Three'],
          ],
        ],
        ['Maths', [['One']]],
      ],
      notYetSorted: [],
    })
    expect(stories.topics[0]?.stories[0]?.entries[0]?.gist).toBe('Argues that rivers rise.')
  })

  it('drops an entry, its Story and its Topic once they leave the 36 hours', async () => {
    const { service, openRouter, subscribe, open } = await startStories()
    await subscribe('journal', [...titled(['Old'], 35), ...titled(['New'], 1)])
    openRouter.sorts(arranging({ Ageing: [['Old']], Rivers: [['New']] }))
    await service.wakeStories()

    service.clock.advance(HOUR_MS)
    expect(shapeOf(await open()).topics).toEqual([
      ['Ageing', [['Old']]],
      ['Rivers', [['New']]],
    ])
    service.clock.advance(1)
    expect(shapeOf(await open())).toEqual({ topics: [['Rivers', [['New']]]], notYetSorted: [] })
  })

  it('returns overview, developing clusters, standouts and resolved Topic briefings, dropping aged-out items cleanly', async () => {
    const { service, openRouter, subscribe, open } = await startStories()
    await subscribe('journal', [...titled(['Report'], 35), ...titled(['Essay'], 2)])
    await subscribe('gazette', titled(['Reply'], 1))
    openRouter.sorts((asked) => {
      const id = new Map(
        asked.messages[1].content
          .split(/^ITEMS \(\d+\)\n/m)[1]!
          .split('\n')
          .map((line) => JSON.parse(line) as { id: number; title: string })
          .map((item) => [item.title, item.id]),
      )
      return completion(
        JSON.stringify({
          overview: 'Flooding led the news alongside a quiet essay.',
          topics: [
            {
              id: 'n1',
              name: 'Rivers',
              briefing: `Flooding hit [[${id.get('Report')}]], with a reply [[${id.get('Reply')}]] and an essay [[${id.get('Essay')}]].`,
              items: [id.get('Report')!, id.get('Reply')!, id.get('Essay')!],
            },
          ],
          developing: [{ sentence: 'Both cover the flood.', items: [id.get('Report')!, id.get('Reply')!] }],
          standouts: [{ itemId: id.get('Essay')!, note: 'A deep look at river gauges.' }],
        }),
      )
    })
    await service.wakeStories()

    const before = await open()
    expect(before.overview).toBe('Flooding led the news alongside a quiet essay.')
    expect(before.developing).toMatchObject([
      {
        sentence: 'Both cover the flood.',
        entries: [{ title: 'Report' }, { title: 'Reply' }],
      },
    ])
    expect(before.standouts).toMatchObject([{ entry: { title: 'Essay' }, note: 'A deep look at river gauges.' }])
    expect(before.topics[0]?.briefing).toEqual([
      { kind: 'text', text: 'Flooding hit ' },
      { kind: 'citation', feedItemId: before.developing[0]!.entries[0]!.feedItemId, feedTitle: 'journal' },
      { kind: 'text', text: ', with a reply ' },
      { kind: 'citation', feedItemId: before.developing[0]!.entries[1]!.feedItemId, feedTitle: 'gazette' },
      { kind: 'text', text: ' and an essay ' },
      { kind: 'citation', feedItemId: before.standouts[0]!.entry.feedItemId, feedTitle: 'journal' },
      { kind: 'text', text: '.' },
    ])

    service.clock.advance(2 * HOUR_MS)
    const after = await open()
    expect(after.developing).toEqual([])
    expect(after.standouts).toMatchObject([{ entry: { title: 'Essay' } }])
    expect(after.topics[0]?.briefing).toEqual([
      { kind: 'text', text: 'Flooding hit , with a reply ' },
      { kind: 'citation', feedItemId: before.developing[0]!.entries[1]!.feedItemId, feedTitle: 'gazette' },
      { kind: 'text', text: ' and an essay ' },
      { kind: 'citation', feedItemId: before.standouts[0]!.entry.feedItemId, feedTitle: 'journal' },
      { kind: 'text', text: '.' },
    ])
  })

  it('shows a sentence for a developing cluster from one publisher too', async () => {
    const { service, openRouter, subscribe, open } = await startStories()
    await subscribe('journal', titled(['Report']))
    await subscribe('journal/second', titled(['Reply']))
    openRouter.sorts(arranging({ Rivers: [['Report', 'Reply']] }, 'Both cover the flood.'))

    await service.wakeStories()

    const page = await open()
    expect(page.developing).toMatchObject([
      { sentence: 'Both cover the flood.', entries: [{ title: 'Report' }, { title: 'Reply' }] },
    ])
    expect(page.topics[0]?.stories).toMatchObject([
      { sentence: 'Both cover the flood.', publishers: ['journal.example'] },
    ])
  })

  it('names another publisher’s copy by its Custom Title, once, and never the same publisher’s', async () => {
    const stories = await startStories()
    await stories.subscribe('journal', linked('Report'))
    stories.service.clock.advance(1_000)
    await stories.subscribe('journal/second', linked('Report'))
    await stories.subscribe('gazette', linked('Report'))
    const gazette = await feedIdOf(stories, 'gazette')
    stories.service.database.$client
      .prepare(`UPDATE subscriptions SET custom_title = 'My Gazette' WHERE feed_id = ?`)
      .run(gazette)
    stories.service.database.$client
      .prepare(
        `INSERT INTO feed_items (feed_id, dedupe_key, identity_kind, title, link, first_seen_at, last_observed_at)
         SELECT feed_id, 'again', identity_kind, title, link, first_seen_at, last_observed_at
         FROM feed_items WHERE feed_id = ?`,
      )
      .run(gazette)

    const { notYetSorted } = await stories.open()

    expect(notYetSorted).toMatchObject([
      { title: 'Report', feedTitle: 'journal', alsoIn: [{ feedId: gazette, feedTitle: 'My Gazette' }] },
    ])
    expect(notYetSorted[0]?.alsoIn).toHaveLength(1)
  })

  it('drops an unsubscribed Feed’s entries at once, and lets the next copy lead a new, unsorted entry', async () => {
    const stories = await startStories()
    await stories.subscribe('journal', [...linked('Report'), ...titled(['Only here'])])
    stories.service.clock.advance(1_000)
    await stories.subscribe('gazette', linked('Report again'))
    stories.openRouter.sorts(arranging({ Rivers: [['Report'], ['Only here']] }))
    await stories.service.wakeStories()
    expect(shapeOf(await stories.open()).notYetSorted).toEqual([])

    await stories.user.delete(`/api/feeds/${await feedIdOf(stories, 'journal')}`)

    const page = await stories.open()
    expect(shapeOf(page)).toEqual({ topics: [], notYetSorted: ['Report again'] })
    expect(page.notYetSorted[0]).toMatchObject({ gist: null, alsoIn: [] })
  })

  it('shows what a model wrote as the text it is', async () => {
    const { service, openRouter, subscribe, open } = await startStories()
    await subscribe('journal', titled(['Report']))
    openRouter.answers(completion(JSON.stringify({ gist: '**Bold** <b>claim</b>' })))
    openRouter.sorts(arranging({ '[Rivers](https://a.example)': [['Report']] }))

    await service.wakeStories()

    const [topic] = (await open()).topics
    expect(topic?.name).toBe('[Rivers](https://a.example)')
    expect(topic?.stories[0]?.entries[0]?.gist).toBe('**Bold** <b>claim</b>')
  })
})
