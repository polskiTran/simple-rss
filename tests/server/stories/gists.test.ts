import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MODEL } from '../../../src/shared/api.js'
import { GIST_PROMPT } from '../../../src/server/stories/gist-prompt.js'
import { answered, completion, COMPLETIONS_URL, gistAnswer, openRouterError } from '../../support/fake-openrouter.js'
import {
  articlePage,
  askedAbout,
  HOUR_MS,
  itemUrl,
  LONG_TEXT,
  MODEL_ACCESS_PATH,
  startStories,
  storedGists,
  STORIES_KEY,
} from '../../support/stories.js'
import type { FixtureResponse } from '../../support/upstream-fixtures.js'

const PAGE_TEXT = 'The linked page says far more about the river than its Feed did. '.repeat(10).trim()

type Started = Awaited<ReturnType<typeof startStories>>

const tiersAsked = ({ openRouter }: Started) => openRouter.asked.map(({ service_tier: tier }) => tier ?? 'standard')

const materialAsked = ({ openRouter }: Started) =>
  openRouter.asked.map(({ messages }) => /^Material \((.*)\):\n([\s\S]*)$/m.exec(messages[1].content)?.slice(1))

describe('the material of a Gist', () => {
  it('is the Feed Content as plain text, at most 4,000 characters, without fetching the page', async () => {
    const stories = await startStories()
    await stories.subscribe('journal', [
      {
        guid: 'a',
        title: 'Depths',
        link: itemUrl('a'),
        content: `<p>un<b>believ</b>able</p><img src="https://a.example/i.png" alt="hidden alt"><p>${'x'.repeat(5_000)}</p>`,
      },
    ])

    await stories.service.wakeStories()

    expect(materialAsked(stories)).toEqual([["the Feed's own content", `unbelievable\n${'x'.repeat(3_987)}`]])
    expect(stories.service.upstream.requestsTo(itemUrl('a'))).toEqual([])
  })

  it('never ends in half a character', async () => {
    const stories = await startStories()
    await stories.subscribe('journal', [{ guid: 'a', title: 'Depths', content: `<p>x${'🌊'.repeat(3_000)}</p>` }])

    await stories.service.wakeStories()

    expect(stories.openRouter.asked[0]?.messages[1].content.isWellFormed()).toBe(true)
  })

  it('is the summary when there is no Feed Content', async () => {
    const stories = await startStories()
    await stories.subscribe('journal', [{ guid: 'a', title: 'Depths', summary: LONG_TEXT }])
    stories.service.database.$client.exec('UPDATE feed_items SET feed_content_markdown = NULL')

    await stories.service.wakeStories()

    expect(materialAsked(stories)).toEqual([["the Feed's summary", LONG_TEXT]])
  })

  it('is the Original webpage when what the Feed gave is thin and the page is longer', async () => {
    const stories = await startStories()
    stories.service.upstream.stub(itemUrl('a'), articlePage(PAGE_TEXT))
    await stories.subscribe('journal', [
      { guid: 'a', title: 'Depths', link: itemUrl('a'), content: '<p>A short teaser for it.</p>' },
    ])

    await stories.service.wakeStories()

    expect(materialAsked(stories)).toEqual([['the linked webpage, extracted', PAGE_TEXT]])
    const dump = JSON.stringify(stories.service.database.$client.prepare('SELECT * FROM feed_items').all())
    expect(dump).not.toContain('far more about the river')
  })

  it('fetches the page below 500 characters and not at 500', async () => {
    const stories = await startStories()
    for (const guid of ['thin', 'enough']) stories.service.upstream.stub(itemUrl(guid), articlePage(PAGE_TEXT))
    await stories.subscribe('journal', [
      { guid: 'thin', title: 'Thin', link: itemUrl('thin'), content: `<p>${'x'.repeat(499)}</p>` },
      { guid: 'enough', title: 'Enough', link: itemUrl('enough'), content: `<p>${'x'.repeat(500)}</p>` },
    ])

    await stories.service.wakeStories()

    expect(stories.service.upstream.requestsTo(itemUrl('thin'))).toHaveLength(1)
    expect(stories.service.upstream.requestsTo(itemUrl('enough'))).toEqual([])
  })

  it.each<[string, FixtureResponse]>([
    ['the page is shorter', articlePage('Tiny.')],
    ['the page cannot be fetched', { status: 500 }],
    ['the page is not a webpage', { headers: { 'content-type': 'application/pdf' }, body: '%PDF' }],
    ['nothing can be extracted', { headers: { 'content-type': 'text/html' }, body: '<html><body></body></html>' }],
  ])('stays what the Feed gave when %s', async (_, page) => {
    const stories = await startStories()
    stories.service.upstream.stub(itemUrl('a'), page)
    await stories.subscribe('journal', [
      { guid: 'a', title: 'Depths', link: itemUrl('a'), content: '<p>A short teaser for the survey.</p>' },
    ])

    await stories.service.wakeStories()

    expect(stories.service.upstream.requestsTo(itemUrl('a'))).toHaveLength(1)
    expect(materialAsked(stories)).toEqual([["the Feed's own content", 'A short teaser for the survey.']])
  })

  it('stays what the Feed gave when there is no link', async () => {
    const stories = await startStories()
    await stories.subscribe('journal', [{ guid: 'a', title: 'Depths', content: '<p>A short teaser for it.</p>' }])

    await stories.service.wakeStories()

    expect(materialAsked(stories)).toEqual([["the Feed's own content", 'A short teaser for it.']])
  })

  it.each([
    ['is shorter than the title', { title: 'A long title about the river', content: '<p>Comments</p>' }],
    ['is empty', { title: 'Depths' }],
  ])('asks nothing and records none when it %s', async (_, fields) => {
    const stories = await startStories()
    await stories.subscribe('journal', [{ guid: 'a', ...fields }])

    await stories.service.wakeStories()

    expect(stories.openRouter.asked).toEqual([])
    expect(storedGists(stories.service)).toMatchObject([{ outcome: 'none', text: null }])
  })

  it('never comes from the Discussion', async () => {
    const stories = await startStories()
    const discussion = 'https://news.example/item?id=1'
    stories.service.upstream.stub(discussion, articlePage(PAGE_TEXT)).stub(itemUrl('a'), { status: 404 })
    await stories.subscribe('journal', [
      { guid: 'a', title: 'Depths', link: itemUrl('a'), comments: discussion, content: '<p>Comments</p>' },
    ])

    await stories.service.wakeStories()

    expect(stories.service.upstream.requestsTo(itemUrl('a'))).toHaveLength(1)
    expect(stories.service.upstream.requestsTo(discussion)).toEqual([])
  })

  it('gives each page its own ten seconds, however long the one before it took', async () => {
    const stories = await startStories()
    const slow = Promise.withResolvers<void>()
    stories.service.upstream
      .stub(itemUrl('a'), { ...articlePage(PAGE_TEXT), heldUntil: slow.promise })
      .stub(itemUrl('b'), articlePage(PAGE_TEXT))
    await stories.subscribe('journal', [
      { guid: 'a', title: 'First', link: itemUrl('a'), content: '<p>Short teaser.</p>', hoursAgo: 1 },
      { guid: 'b', title: 'Second', link: itemUrl('b'), content: '<p>Short teaser.</p>', hoursAgo: 2 },
    ])

    const pass = stories.service.wakeStories()
    await expect.poll(() => stories.service.upstream.requestsTo(itemUrl('a')).length).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 300))
    slow.resolve()
    await pass

    const second = stories.service.logs.find(({ operation, path }) => operation === 'gist' && path === '/b')
    expect(second?.durationMs).toBeLessThan(250)
    expect(second?.queueMs).toBeLessThan(50)
  })
})

describe('the request for a Gist', () => {
  it('carries one Feed Item and the settings it was tested with', async () => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', [{ guid: 'a', title: 'Depths', content: `<p>${LONG_TEXT}</p>` }], 'River Journal')

    await service.wakeStories()

    const [request] = service.upstream.requestsTo(COMPLETIONS_URL)
    expect(request).toMatchObject({ method: 'POST', headers: { authorization: `Bearer ${STORIES_KEY}` } })
    expect(openRouter.asked).toEqual([
      {
        model: DEFAULT_MODEL,
        messages: [
          { role: 'system', content: GIST_PROMPT },
          {
            role: 'user',
            content: `Title: Depths\nFeed: River Journal\nMaterial (the Feed's own content):\n${LONG_TEXT}`,
          },
        ],
        reasoning: { effort: 'minimal' },
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'gist',
            strict: true,
            schema: {
              type: 'object',
              properties: { gist: { type: 'string', description: 'The Gist, or an empty string when there is none.' } },
              required: ['gist'],
              additionalProperties: false,
            },
          },
        },
        max_tokens: 1000,
        service_tier: 'flex',
        provider: { require_parameters: true, data_collection: 'deny' },
      },
    ])
  })

  it('leaves reasoning out when the model has no Gist effort', async () => {
    const { service, openRouter, subscribe } = await startStories()
    service.database.$client.exec('UPDATE model_access SET gist_effort = NULL')
    await subscribe('journal', [{ guid: 'a', title: 'Depths', content: `<p>${LONG_TEXT}</p>` }])

    await service.wakeStories()

    expect(openRouter.asked).toHaveLength(1)
    expect(openRouter.asked[0]).not.toHaveProperty('reasoning')
  })

  it('is one per entry, about its leader, with no other Feed Item’s text', async () => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', [
      { guid: 'a', title: 'Alpha', link: itemUrl('a'), content: `<p>alpha-text ${LONG_TEXT}</p>`, hoursAgo: 1 },
      { guid: 'b', title: 'Beta', link: itemUrl('b'), content: `<p>beta-text ${LONG_TEXT}</p>`, hoursAgo: 2 },
    ])
    service.clock.advance(1_000)
    await subscribe('repeats', [
      { guid: 'c', title: 'Alpha again', link: itemUrl('a'), content: `<p>copy-text ${LONG_TEXT}</p>` },
    ])

    await service.wakeStories()

    const texts = openRouter.asked.map(({ messages }) => messages[1].content)
    expect(texts.map((text) => text.match(/alpha-text|beta-text|copy-text/g))).toEqual([['alpha-text'], ['beta-text']])
  })
})

describe('the outcome of a Gist', () => {
  const one = [{ guid: 'a', title: 'Depths', content: `<p>${LONG_TEXT}</p>` }]

  it('is written, trimmed and otherwise as it came, and never asked for again', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(gistAnswer('  **Argues** <b>rivers</b> rise.\n'))
    await subscribe('journal', one)
    const attempted_at = service.clock.now().toISOString()

    await service.wakeStories()
    service.clock.advance(2 * HOUR_MS)
    await service.wakeStories()

    expect(storedGists(service)).toEqual([
      { title: 'Depths', outcome: 'written', text: '**Argues** <b>rivers</b> rise.', attempted_at },
    ])
    expect(openRouter.asked).toHaveLength(1)
  })

  it('is written at 300 characters', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(gistAnswer('x'.repeat(300)))
    await subscribe('journal', one)
    await service.wakeStories()
    expect(storedGists(service)).toMatchObject([{ outcome: 'written' }])
  })

  it.each<[string, FixtureResponse]>([
    ['an empty Gist', gistAnswer(' \n ')],
    ['a Gist over 300 characters', gistAnswer('x'.repeat(301))],
    ['an answer cut off at max_tokens', completion('{"gist":"Argues', 'length')],
    ['a complete answer marked as cut off', completion('{"gist":"Argues."}', 'length')],
    ['a filtered answer', completion('{"gist":"Argues."}', 'content_filter')],
    ['a refusal with no content', completion(null)],
    ['an answer in parts', completion([{ type: 'text', text: '{"gist":"Argues."}' }])],
    ['an answer that is not JSON', completion('Argues.')],
    ['an answer of another shape', completion('{"summary":"Argues."}')],
    ['an answer with more than the schema allows', completion('{"gist":"Argues.","topic":"x"}')],
  ])('is none for %s, and final', async (_, answer) => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(answer)
    await subscribe('journal', one)

    await service.wakeStories()
    service.clock.advance(2 * HOUR_MS)
    await service.wakeStories()

    expect(storedGists(service)).toMatchObject([{ outcome: 'none', text: null }])
    expect(openRouter.asked).toHaveLength(1)
  })

  const brokenOff = (): FixtureResponse => ({
    headers: { 'content-type': 'application/json' },
    body: new ReadableStream<Uint8Array>({ pull: (controller) => controller.error(new Error('socket closed')) }),
  })
  it.each<[string, FixtureResponse | (() => FixtureResponse)]>([
    ['an HTTP error', openRouterError(500, 'Internal Server Error')],
    ['a rate limit', openRouterError(429, 'Slow down')],
    ['an error inside a 200', openRouterError(502, 'Provider error', 200)],
    ['a choice that ended in an error', completion('{"gist":"Argues."}', 'error')],
    ['an answer that breaks off', brokenOff],
    ['a 200 that is not a completion', answered({ id: 'gen-1' })],
  ])('is failed for %s, and tried again after an hour, not before', async (_, answer) => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(answer)
    await subscribe('journal', one)

    await service.wakeStories()
    expect(storedGists(service)).toMatchObject([{ outcome: 'failed', text: null }])

    openRouter.answers(gistAnswer('Argues.'))
    service.clock.advance(HOUR_MS - 1)
    await service.wakeStories()
    expect(openRouter.asked).toHaveLength(2)

    service.clock.advance(1)
    await service.wakeStories()
    expect(storedGists(service)).toMatchObject([{ outcome: 'written', text: 'Argues.' }])
  })

  it('stays failed once its entry has left the window', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(openRouterError(500, 'Internal Server Error'))
    await subscribe('journal', one)
    await service.wakeStories()

    service.clock.advance(36 * HOUR_MS)
    await service.wakeStories()

    expect(openRouter.asked).toHaveLength(2)
  })

  it('is asked for again at the standard tier, at once and with the same question, when flex does not answer', async () => {
    const stories = await startStories()
    const { service, openRouter, subscribe } = stories
    openRouter.answers(({ service_tier: tier }) =>
      tier === 'flex' ? openRouterError(503, 'No capacity') : gistAnswer('Argues.'),
    )
    await subscribe('journal', one)

    await service.wakeStories()

    expect(storedGists(service)).toMatchObject([{ outcome: 'written', text: 'Argues.' }])
    expect(tiersAsked(stories)).toEqual(['flex', 'standard'])
    const [flex, standard] = openRouter.asked
    expect({ ...standard, service_tier: 'flex' }).toEqual(flex)
  })

  describe('when a tier is slow', () => {
    afterEach(() => void vi.useRealTimers())

    it('goes to the standard tier once flex has taken 30 seconds, and gives that tier longer', async () => {
      const stories = await startStories()
      const { service, openRouter, subscribe } = stories
      const standard = Promise.withResolvers<void>()
      openRouter.answers(({ service_tier: tier }) => ({
        ...gistAnswer(`Argues at ${String(tier)}.`),
        heldUntil: tier === 'flex' ? new Promise<void>(() => {}) : standard.promise,
      }))
      await subscribe('journal', one)
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

      const pass = service.wakeStories()
      await vi.waitUntil(() => openRouter.asked.length === 1)
      await vi.advanceTimersByTimeAsync(29_000)
      expect(tiersAsked(stories)).toEqual(['flex'])

      await vi.advanceTimersByTimeAsync(1_000)
      await vi.waitUntil(() => openRouter.asked.length === 2)
      expect(tiersAsked(stories)).toEqual(['flex', 'standard'])

      await vi.advanceTimersByTimeAsync(60_000)
      standard.resolve()
      await pass
      expect(storedGists(service)).toMatchObject([{ outcome: 'written', text: 'Argues at undefined.' }])
      expect(service.logs.filter(({ message }) => message === 'stories.gist_asked')).toMatchObject([
        { tier: 'flex', outcome: 'no-answer', cause: 'timeout' },
        { tier: 'standard', outcome: 'answered' },
      ])
    })
  })

  it('is asked for once when flex answers, even with nothing usable', async () => {
    const stories = await startStories()
    stories.openRouter.answers(completion('not JSON'))
    await stories.subscribe('journal', one)

    await stories.service.wakeStories()

    expect(tiersAsked(stories)).toEqual(['flex'])
  })

  it('is not asked for again once the key is removed', async () => {
    const stories = await startStories()
    const { service, openRouter, user, subscribe } = stories
    const held = Promise.withResolvers<void>()
    openRouter.answers({ ...openRouterError(503, 'No capacity'), heldUntil: held.promise })
    await subscribe('journal', one)

    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(1)
    await user.delete(MODEL_ACCESS_PATH)
    held.resolve()
    await pass

    expect(tiersAsked(stories)).toEqual(['flex'])
    expect(storedGists(service)).toEqual([])
  })

  it('logs the tier, the time taken and the cause of every request', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(({ service_tier: tier }) =>
      tier === 'flex' ? openRouterError(502, 'Provider error', 200) : gistAnswer('Argues.'),
    )
    await subscribe('journal', one)

    await service.wakeStories()

    expect(service.logs.filter(({ message }) => message === 'stories.gist_asked')).toMatchObject([
      { tier: 'flex', outcome: 'no-answer', cause: 'error_answer', status: 502, durationMs: expect.any(Number) },
      { tier: 'standard', outcome: 'answered', durationMs: expect.any(Number) },
    ])
  })

  it('fetches a thin page again when a failed Gist is tried again', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(openRouterError(500, 'Internal Server Error'))
    service.upstream.stub(itemUrl('a'), articlePage(PAGE_TEXT))
    await subscribe('journal', [{ guid: 'a', title: 'Depths', link: itemUrl('a'), content: '<p>Short teaser.</p>' }])

    await service.wakeStories()
    service.clock.advance(HOUR_MS)
    await service.wakeStories()

    expect(service.upstream.requestsTo(itemUrl('a'))).toHaveLength(2)
  })

  it('cannot be stored with a text unless it is written, or written without one', async () => {
    const { service, subscribe } = await startStories()
    await subscribe('journal', one)
    const insert = service.database.$client.prepare(
      `INSERT INTO gists (feed_item_id, outcome, text, attempted_at) SELECT id, ?, ?, '' FROM feed_items`,
    )
    expect(() => insert.run('written', null)).toThrow(/CHECK constraint/)
    expect(() => insert.run('failed', 'Argues.')).toThrow(/CHECK constraint/)
    expect(() => insert.run('pending', null)).toThrow(/CHECK constraint/)
  })
})

describe('what a Gist leaves behind', () => {
  it('goes with its Feed Item when Retention removes it', async () => {
    const { service, user, subscribe } = await startStories()
    await subscribe('journal', [{ guid: 'a', title: 'Depths', content: `<p>${LONG_TEXT}</p>` }])
    await service.wakeStories()
    expect(storedGists(service)).toHaveLength(1)

    const { subscriptions } = (await (await user.get('/api/feeds')).json()) as { subscriptions: { feedId: number }[] }
    await user.delete(`/api/feeds/${subscriptions[0]?.feedId}`)
    await service.wakeScheduler()

    expect(service.database.$client.prepare('SELECT * FROM gists').all()).toEqual([])
  })

  it('is no title, material, Gist, prompt or key in any log record, and no Gist in the JSON export', async () => {
    const { service, openRouter, user, subscribe } = await startStories()
    const secrets = [
      'Secret-title',
      'secret-material',
      'secret-page',
      'secret-gist',
      GIST_PROMPT.slice(0, 40),
      STORIES_KEY,
    ]
    service.upstream.stub(itemUrl('thin'), articlePage(`secret-page ${PAGE_TEXT}`))
    await subscribe('journal', [
      { guid: 'a', title: 'Secret-title A', content: `<p>secret-material ${LONG_TEXT}</p>` },
      { guid: 'thin', title: 'Secret-title B', link: itemUrl('thin'), content: '<p>secret-material, short.</p>' },
      { guid: 'c', title: 'Secret-title C', content: `<p>secret-material C ${LONG_TEXT}</p>` },
      { guid: 'd', title: 'Secret-title D', content: `<p>secret-material D ${LONG_TEXT}</p>` },
      { guid: 'e', title: 'Secret-title E', content: `<p>secret-material E ${LONG_TEXT}</p>` },
    ])
    service.database.$client.exec(
      `CREATE TRIGGER refuse BEFORE INSERT ON gists WHEN new.text = 'secret-gist E' BEGIN SELECT RAISE(ABORT, 'disk trouble'); END`,
    )
    openRouter.answers((asked) => {
      const title = askedAbout(asked)
      if (title.endsWith('C')) return openRouterError(500, `secret-material ${title}`)
      if (title.endsWith('D')) return completion('secret-gist, not JSON')
      return gistAnswer(`secret-gist ${title.slice(-1)}`)
    })

    await service.wakeStories()

    expect(storedGists(service).map(({ outcome }) => outcome)).toEqual(['written', 'written', 'failed', 'none'])
    const logs = JSON.stringify(service.logs)
    expect(logs).toContain('stories.gists_attempted')
    expect(logs).toContain('disk trouble')
    for (const secret of secrets) expect(logs).not.toContain(secret)
    expect(await (await user.get('/api/export')).text()).not.toContain('secret-gist')
  })
})
