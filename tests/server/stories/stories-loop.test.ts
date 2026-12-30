import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from '../../../src/server/logger.js'
import { applyMigrations } from '../../../src/server/persistence/migrations.js'
import { openDatabase } from '../../../src/server/persistence/database.js'
import { SortingState } from '../../../src/server/stories/sorting-state.js'
import { StoriesLoop } from '../../../src/server/stories/stories-loop.js'
import { createRetrieval, type Retrieval } from '../../../src/server/upstream/retrieval.js'
import { ManualClock } from '../../support/manual-clock.js'
import { gistAnswer, openRouterError } from '../../support/fake-openrouter.js'
import { ReaderWorkerFixtures } from '../../support/reader-worker-fixtures.js'
import { UpstreamFixtures } from '../../support/upstream-fixtures.js'
import {
  articlePage,
  askedAbout,
  GISTS_AT_ONCE,
  HOUR_MS,
  itemUrl,
  LONG_TEXT,
  MODEL_ACCESS_PATH,
  startStories,
  storedGists,
  STORIES_KEY,
} from '../../support/stories.js'

const OTHER_KEY = 'sk-or-v1-other-key-9c1d'

const items = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    guid: `item-${index}`,
    title: `Item ${index}`,
    content: `<p>${index} ${LONG_TEXT}</p>`,
    hoursAgo: index + 1,
  }))

const thin = (guid: string, hoursAgo = 1) => ({
  guid,
  title: guid,
  link: itemUrl(guid),
  content: '<p>A short teaser here.</p>',
  hoursAgo,
})

describe('a pass', () => {
  it('attempts every entry without a Gist, newest first', async () => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', items(5))

    await service.wakeStories()

    expect(openRouter.asked.map(askedAbout)).toEqual(['Item 0', 'Item 1', 'Item 2', 'Item 3', 'Item 4'])
    expect(storedGists(service)).toHaveLength(5)
  })

  it('asks about as many at once as Retrieval lets it, and no more', async () => {
    const { service, openRouter, subscribe } = await startStories()
    const releases: (() => void)[] = []
    openRouter.answers(() => {
      const { promise, resolve } = Promise.withResolvers<void>()
      releases.push(resolve)
      return { ...gistAnswer('Argues.'), heldUntil: promise }
    })
    await subscribe('journal', items(GISTS_AT_ONCE + 2))

    const pass = service.wakeStories()
    await expect.poll(() => releases.length).toBe(GISTS_AT_ONCE)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(releases).toHaveLength(GISTS_AT_ONCE)

    releases[0]?.()
    await expect.poll(() => releases.length).toBe(GISTS_AT_ONCE + 1)
    releases[1]?.()
    await expect.poll(() => releases.length).toBe(GISTS_AT_ONCE + 2)
    for (const release of releases) release()
    await pass
    expect(storedGists(service)).toHaveLength(GISTS_AT_ONCE + 2)
  })

  it('never overlaps another', async () => {
    const { service, openRouter, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    openRouter.answers({ ...gistAnswer('Argues.'), heldUntil: held.promise })
    await subscribe('journal', items(1))

    const passes = [service.wakeStories(), service.wakeStories()]
    await expect.poll(() => openRouter.asked.length).toBe(1)
    passes.push(service.wakeStories())
    held.resolve()
    await Promise.all(passes)

    expect(openRouter.asked).toHaveLength(1)
  })

  it('does nothing without a key and model', async () => {
    const { service, user, subscribe } = await startStories()
    await user.delete(MODEL_ACCESS_PATH)
    service.upstream.stub(itemUrl('a'), articlePage(LONG_TEXT))
    await subscribe('journal', [thin('a'), { guid: 'empty', title: 'Empty' }])
    const before = service.upstream.requests.length

    await service.wakeStories()

    expect(service.upstream.requests).toHaveLength(before)
    expect(storedGists(service)).toEqual([])
  })

  it('goes on when a Feed Item disappears under it', async () => {
    const { service, openRouter, subscribe } = await startStories()
    const last = `Item ${GISTS_AT_ONCE + 1}`
    openRouter.answers((asked) => {
      if (askedAbout(asked) === 'Item 0') {
        service.database.$client.exec(`DELETE FROM feed_items WHERE title IN ('Item 0', '${last}')`)
      }
      return gistAnswer('Argues.')
    })
    await subscribe('journal', items(GISTS_AT_ONCE + 2))

    await service.wakeStories()

    expect(storedGists(service)).toHaveLength(GISTS_AT_ONCE)
    expect(openRouter.asked.map(askedAbout)).not.toContain(last)
    expect(service.logs.filter(({ level }) => level === 'error')).toEqual([])
  })

  it('sends nothing more about a Feed unsubscribed under it', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers(() => {
      service.database.$client.exec('DELETE FROM subscriptions')
      return gistAnswer('Argues.')
    })
    await subscribe('journal', items(GISTS_AT_ONCE + 3))

    await service.wakeStories()

    expect(openRouter.asked.length).toBeLessThanOrEqual(GISTS_AT_ONCE)
  })

  it('logs one Feed Item’s unexpected error and goes on', async () => {
    const { service, subscribe } = await startStories()
    await subscribe('journal', items(3))
    service.database.$client.exec(
      `CREATE TRIGGER refuse BEFORE INSERT ON gists
       WHEN new.feed_item_id = (SELECT id FROM feed_items WHERE title = 'Item 0')
       BEGIN SELECT RAISE(ABORT, 'disk trouble'); END`,
    )

    await service.wakeStories()

    expect(storedGists(service)).toHaveLength(2)
    expect(service.logs.filter(({ message }) => message === 'stories.gist_failed')).toHaveLength(1)
  })
})

describe('the key during a pass', () => {
  it('stops further requests once removed, and keeps the answers already on their way', async () => {
    const { service, openRouter, user, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    openRouter.answers({ ...gistAnswer('Argues.'), heldUntil: held.promise })
    await subscribe('journal', items(GISTS_AT_ONCE + 3))

    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(GISTS_AT_ONCE)
    await user.delete(MODEL_ACCESS_PATH)
    held.resolve()
    await pass

    expect(openRouter.asked).toHaveLength(GISTS_AT_ONCE)
    expect(storedGists(service)).toHaveLength(GISTS_AT_ONCE)
  })

  it('fetches no page once removed', async () => {
    const { service, openRouter, user, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    openRouter.answers({ ...gistAnswer('Argues.'), heldUntil: held.promise })
    service.upstream.stub(itemUrl('thin'), articlePage(LONG_TEXT))
    await subscribe('journal', [...items(GISTS_AT_ONCE), thin('thin', 30)])

    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(GISTS_AT_ONCE)
    await user.delete(MODEL_ACCESS_PATH)
    held.resolve()
    await pass

    expect(service.upstream.requestsTo(itemUrl('thin'))).toEqual([])
  })

  it('is not sent after being removed while a page was fetched', async () => {
    const { service, openRouter, user, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    service.upstream.stub(itemUrl('a'), { ...articlePage(LONG_TEXT), heldUntil: held.promise })
    await subscribe('journal', [thin('a')])

    const pass = service.wakeStories()
    await expect.poll(() => service.upstream.requestsTo(itemUrl('a')).length).toBe(1)
    await user.delete(MODEL_ACCESS_PATH)
    held.resolve()
    await pass

    expect(openRouter.asked).toEqual([])
    expect(storedGists(service)).toEqual([])
  })

  it('is used at once when replaced', async () => {
    const { service, openRouter, saveKey, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    const keys: string[] = []
    openRouter.issue(OTHER_KEY).answers((_, key) => {
      keys.push(key)
      return { ...gistAnswer('Argues.'), heldUntil: held.promise }
    })
    await subscribe('journal', items(GISTS_AT_ONCE + 2))

    const pass = service.wakeStories()
    await expect.poll(() => keys.length).toBe(GISTS_AT_ONCE)
    await saveKey(OTHER_KEY)
    held.resolve()
    await pass

    expect(keys).toEqual([...Array<string>(GISTS_AT_ONCE).fill(STORIES_KEY), OTHER_KEY, OTHER_KEY])
  })

  it('uses the replacement key for the standard retry when the key changes during flex', async () => {
    const { service, openRouter, saveKey, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    const keys: string[] = []
    openRouter.issue(OTHER_KEY).answers(({ service_tier: tier }, key) => {
      keys.push(key)
      return tier === 'flex'
        ? { ...openRouterError(503, 'No capacity'), heldUntil: held.promise }
        : gistAnswer('Argues.')
    })
    await subscribe('journal', items(1))

    const pass = service.wakeStories()
    await expect.poll(() => keys.length).toBe(1)
    await saveKey(OTHER_KEY)
    held.resolve()
    await pass

    expect(keys).toEqual([STORIES_KEY, OTHER_KEY])
    expect(storedGists(service)).toMatchObject([{ outcome: 'written' }])
  })
})

describe('an account failure', () => {
  const FAILURES = [
    [401, 'key-refused'],
    [402, 'out-of-credits'],
    [404, 'model-unavailable'],
  ] as const
  const ANSWERS = FAILURES.flatMap(([code, failure]) => [
    { how: `HTTP ${code}`, failure, answer: openRouterError(code, 'No') },
    { how: `${code} inside a 200`, failure, answer: openRouterError(code, 'No', 200) },
  ])

  it.each(ANSWERS)('$how ends the pass, records nothing, and waits an hour', async ({ failure, answer }) => {
    const { service, openRouter, subscribe } = await startStories()
    const second = Promise.withResolvers<void>()
    openRouter.answers((asked) =>
      askedAbout(asked) === 'Item 0' ? answer : { ...gistAnswer('Argues.'), heldUntil: second.promise },
    )
    await subscribe('journal', items(GISTS_AT_ONCE + 3))

    await service.wakeStories()

    expect(openRouter.asked.length).toBeLessThanOrEqual(GISTS_AT_ONCE)
    expect(storedGists(service)).toEqual([])
    expect(service.logs.filter(({ message }) => message === 'stories.account_failed')).toMatchObject([{ failure }])

    const asked = openRouter.asked.length
    openRouter.answers(gistAnswer('Argues.'))
    service.clock.advance(HOUR_MS - 1)
    await service.wakeStories()
    expect(openRouter.asked).toHaveLength(asked)

    service.clock.advance(1)
    await service.wakeStories()
    expect(storedGists(service)).toHaveLength(GISTS_AT_ONCE + 3)
  })

  it('is forgotten once a key is saved', async () => {
    const { service, openRouter, saveKey, subscribe } = await startStories()
    openRouter.answers(openRouterError(402, 'No credits'))
    await subscribe('journal', items(2))
    await service.wakeStories()
    openRouter.answers(gistAnswer('Argues.'))

    await saveKey()
    await service.wakeStories()

    expect(storedGists(service)).toHaveLength(2)
  })

  it('of a key replaced since the request does not hold back the new one', async () => {
    const { service, openRouter, saveKey, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    openRouter
      .issue(OTHER_KEY)
      .answers((_, key) =>
        key === OTHER_KEY ? gistAnswer('Argues.') : { ...openRouterError(401, 'No'), heldUntil: held.promise },
      )
    await subscribe('journal', items(GISTS_AT_ONCE + 2))

    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(GISTS_AT_ONCE)
    await saveKey(OTHER_KEY)
    held.resolve()
    await pass
    expect(storedGists(service)).toHaveLength(2)

    await service.wakeStories()
    expect(storedGists(service)).toHaveLength(GISTS_AT_ONCE + 2)
  })
})

describe('when the loop runs', () => {
  afterEach(() => void vi.useRealTimers())

  it('starts a pass as soon as a key and model are saved, without waiting for a wake', async () => {
    const { service, saveKey, subscribe } = await startStories({ stories: { nudges: true } })
    await subscribe('journal', items(1))

    await saveKey()

    await expect.poll(() => storedGists(service)).toHaveLength(1)
  })

  it('runs again after a pass that a saved key found ending', async () => {
    const { service, openRouter, saveKey, subscribe } = await startStories({ stories: { nudges: true } })
    const held = Promise.withResolvers<void>()
    openRouter
      .issue(OTHER_KEY)
      .answers((_, key) =>
        key === OTHER_KEY ? gistAnswer('Argues.') : { ...openRouterError(401, 'No'), heldUntil: held.promise },
      )
    await subscribe('journal', items(2))
    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(2)

    await saveKey(OTHER_KEY)
    held.resolve()
    await pass

    expect(storedGists(service)).toHaveLength(2)
  })

  it('wakes once a minute between start and stop', async () => {
    vi.useFakeTimers()
    let wakes = 0
    const db = openDatabase(':memory:')
    applyMigrations(db)
    const clock = new ManualClock()
    const state = new SortingState(db)
    state.opened(clock.now())
    const loop = new StoriesLoop({
      state,
      sorting: { isDue: () => false, attempt: () => Promise.reject(new Error('unexpected sorting')) },
      gists: {
        dueFeedItemIds: () => {
          wakes += 1
          return []
        },
        attempt: () => Promise.reject(new Error('unexpected attempt')),
      },
      modelAccess: {
        held: () => ({ key: STORIES_KEY, model: 'publisher/model', gistEffort: null, sortingEffort: null }),
      },
      clock,
      logger: createLogger({ level: 'error', sink: () => {} }),
    })

    loop.start()
    await vi.advanceTimersByTimeAsync(59_999)
    expect(wakes).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(wakes).toBe(1)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(wakes).toBe(3)

    await loop.stop()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(wakes).toBe(3)
  })

  it('delays no poll while a model answer is held', async () => {
    const { service, openRouter, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    openRouter.answers({ ...gistAnswer('Argues.'), heldUntil: held.promise })
    await subscribe('journal', items(2))
    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(2)

    service.clock.advance(24 * HOUR_MS)
    const polls = service.upstream.requestsTo('https://journal.example/feed').length
    await service.wakeScheduler()
    expect(service.upstream.requestsTo('https://journal.example/feed')).toHaveLength(polls + 1)
    expect(storedGists(service)).toEqual([])

    held.resolve()
    await pass
  })
})

describe('stopping the service', () => {
  const never = new Promise<void>(() => {})

  async function stopsPromptly(stop: () => Promise<void>, pass: Promise<void>) {
    const startedAt = performance.now()
    await stop()
    await pass
    expect(performance.now() - startedAt).toBeLessThan(1_500)
  }

  it('cancels the requests in flight, records nothing for them, and starts no more', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers({ ...gistAnswer('Argues.'), heldUntil: never })
    await subscribe('journal', items(GISTS_AT_ONCE + 2))
    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(GISTS_AT_ONCE)

    await stopsPromptly(service.stop, pass)

    expect(openRouter.asked).toHaveLength(GISTS_AT_ONCE)
    expect(service.logs.map(({ message }) => message)).not.toContain('server.stop_forced')
    await service.restart()
    expect(storedGists(service)).toEqual([])
  })

  it('cancels a page fetch in flight and the one waiting for it', async () => {
    const { service, subscribe } = await startStories()
    for (const guid of ['a', 'b']) service.upstream.stub(itemUrl(guid), { ...articlePage(LONG_TEXT), heldUntil: never })
    await subscribe('journal', [thin('a', 1), thin('b', 2)])
    const pass = service.wakeStories()
    await expect.poll(() => service.upstream.requestsTo(itemUrl('a')).length).toBe(1)

    await stopsPromptly(service.stop, pass)

    expect(service.upstream.aborted).toContain(itemUrl('a'))
    expect(service.upstream.requestsTo(itemUrl('b'))).toEqual([])
  })

  it('cancels an extraction in flight', async () => {
    const readerWorker = new ReaderWorkerFixtures()
    const { service, openRouter, subscribe } = await startStories({ readerWorkerUrl: readerWorker.url })
    service.upstream.stub(itemUrl('a'), articlePage(LONG_TEXT))
    await subscribe('journal', [thin('a')])
    const held = await readerWorker.holdNext()
    const pass = service.wakeStories()
    await held.entered

    await stopsPromptly(service.stop, pass)

    expect(service.logs.map(({ message }) => message)).toContain('reader.extraction_cancelled')
    expect(openRouter.asked).toEqual([])
  })

  const nothingWithoutPage = [
    { guid: 'a', title: 'A title longer than its teaser', link: itemUrl('a'), content: '<p>Comments</p>' },
  ]

  it('settles nothing about a Feed Item whose page was being fetched', async () => {
    const { service, subscribe } = await startStories()
    service.upstream.stub(itemUrl('a'), { ...articlePage(LONG_TEXT), heldUntil: never })
    await subscribe('journal', nothingWithoutPage)
    const pass = service.wakeStories()
    await expect.poll(() => service.upstream.requestsTo(itemUrl('a')).length).toBe(1)

    await stopsPromptly(service.stop, pass)

    await service.restart()
    expect(storedGists(service)).toEqual([])
  })

  it('settles nothing about a Feed Item whose page was being extracted', async () => {
    const readerWorker = new ReaderWorkerFixtures()
    const { service, subscribe } = await startStories({ readerWorkerUrl: readerWorker.url })
    service.upstream.stub(itemUrl('a'), articlePage(LONG_TEXT))
    await subscribe('journal', nothingWithoutPage)
    const held = await readerWorker.holdNext()
    const pass = service.wakeStories()
    await held.entered

    await stopsPromptly(service.stop, pass)

    await service.restart()
    expect(storedGists(service)).toEqual([])
  })
})

describe('a retrieval this installation was too busy to start', () => {
  it.each(['gist', 'model'] as const)(
    'records nothing for the %s operation, and is made at the next wake',
    async (operation) => {
      const upstream = new UpstreamFixtures()
      let busy = true
      const retrieval = createRetrieval({
        httpClient: upstream.client,
        resolve: upstream.resolve,
        logger: createLogger({ level: 'error', sink: () => {} }),
        canonicalOrigin: new URL('https://reader.test'),
      })
      const refusing: Retrieval = {
        retrieve: retrieval.retrieve,
        retrieveBytes: (request) =>
          busy && request.operation === operation
            ? Promise.resolve({ ok: false, code: 'busy', reason: 'no retrieval slot available' })
            : retrieval.retrieveBytes(request),
      }
      const { service, subscribe } = await startStories({ upstream, retrieval: refusing })
      upstream.stub(itemUrl('a'), articlePage(LONG_TEXT))
      await subscribe('journal', [thin('a')])

      await service.wakeStories()
      expect(storedGists(service)).toEqual([])

      busy = false
      await service.wakeStories()
      expect(storedGists(service)).toMatchObject([{ outcome: 'written' }])
    },
  )
})
