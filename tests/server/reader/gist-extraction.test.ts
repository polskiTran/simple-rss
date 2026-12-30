import { describe, expect, it, vi } from 'vitest'
import { readerArticleSchema } from '../../../src/shared/api.js'
import { GIST_EXTRACTION_LIMIT_MS } from '../../../src/server/reader/reader-extractor.js'
import { queuedExtractions, ReaderWorkerFixtures } from '../../support/reader-worker-fixtures.js'
import { gistAnswer } from '../../support/fake-openrouter.js'
import type { TestService } from '../../support/service-harness.js'
import { articlePage, askedAbout, itemUrl, LONG_TEXT, startStories, storedGists } from '../../support/stories.js'

const GUIDS = ['gist', 'first', 'second'] as const

async function start() {
  const readerWorker = new ReaderWorkerFixtures()
  const stories = await startStories({ readerWorkerUrl: readerWorker.url })
  const { service, user, subscribe } = stories
  for (const guid of GUIDS) service.upstream.stub(itemUrl(guid), articlePage(`${guid} page. ${LONG_TEXT}`))
  await subscribe(
    'journal',
    GUIDS.map((guid) => ({
      guid,
      title: guid,
      link: itemUrl(guid),
      content: `<p>${guid === 'gist' ? 'A short teaser.' : LONG_TEXT}</p>`,
    })),
  )
  const ids = new Map(
    service.database.$client
      .prepare<[], { title: string; id: number }>('SELECT title, id FROM feed_items')
      .all()
      .map(({ title, id }) => [title, id]),
  )
  const read = (guid: (typeof GUIDS)[number]) => user.get(`/api/items/${ids.get(guid)}/reader`)
  return { ...stories, readerWorker, read }
}

const extractedForReader = ({ logs }: TestService) =>
  logs.filter(({ message, outcome }) => message === 'reader.trace' && outcome === 'extracted').length

const FEED_TEXT_ASKED = /Material \(the Feed's own content\):\nA short teaser\./

describe('extraction for a Gist', () => {
  it('waits behind every Reader task, even one that arrived later', async () => {
    const { service, openRouter, readerWorker, read } = await start()
    let readBeforeGist = 0
    openRouter.answers((asked) => {
      if (askedAbout(asked) === 'gist') readBeforeGist = extractedForReader(service)
      return gistAnswer('Argues.')
    })
    const held = await readerWorker.holdNext()
    const first = read('first')
    await held.entered
    const pass = service.wakeStories()
    await vi.waitFor(() => expect(queuedExtractions(service.logs)).toBe(2))
    const second = read('second')
    await vi.waitFor(() => expect(queuedExtractions(service.logs)).toBe(3))

    held.release()
    expect((await first).status).toBe(200)
    expect((await second).status).toBe(200)
    await pass

    expect(readBeforeGist).toBe(2)
  })

  it('that hangs is ended, so the Reader still answers inside its budget', async () => {
    const { service, openRouter, readerWorker, read } = await start()
    const held = await readerWorker.holdNext()
    const pass = service.wakeStories()
    await held.entered

    const article = await read('first')

    expect(article.status).toBe(200)
    expect(readerArticleSchema.parse(await article.json()).markdown).toContain('first page.')
    await pass
    expect(service.logs.map(({ message }) => message)).toContain('reader.gist_extraction_overran')
    expect(openRouter.asked.find((asked) => askedAbout(asked) === 'gist')?.messages[1].content).toMatch(FEED_TEXT_ASKED)
    expect(storedGists(service)).toHaveLength(3)
  })

  it('is not charged for the time before the worker starts on it', async () => {
    const { service, readerWorker } = await start()
    const held = await readerWorker.holdNextBeforeItStarts()
    const pass = service.wakeStories()
    await held.entered

    await new Promise((resolve) => setTimeout(resolve, GIST_EXTRACTION_LIMIT_MS + 300))
    held.release()
    await pass

    expect(service.logs.map(({ message }) => message)).not.toContain('reader.gist_extraction_overran')
  })

  it('has a limit that the Reader does not share', async () => {
    const { readerWorker, read } = await start()
    const held = await readerWorker.holdNext()
    const article = read('first')
    await held.entered

    await new Promise((resolve) => setTimeout(resolve, GIST_EXTRACTION_LIMIT_MS + 300))
    held.release()

    expect((await article).status).toBe(200)
  })

  it('keeps no article for the Reader, which fetches the page itself', async () => {
    const { service, read } = await start()

    await service.wakeStories()
    expect((await read('gist')).status).toBe(200)

    expect(service.upstream.requestsTo(itemUrl('gist'))).toHaveLength(2)
  })
})
