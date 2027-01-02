import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL } from '../../../src/shared/api.js'
import { SORT_PROMPT } from '../../../src/server/stories/sort-prompt.js'
import {
  answered,
  completion,
  gistAnswer,
  itemsAsked,
  openRouterError,
  sortingAnswer,
  arranging,
  currentKeyOf,
} from '../../support/fake-openrouter.js'
import { HOUR_MS, MODEL_ACCESS_PATH, shapeOf, startStories, STORIES_KEY, titled } from '../../support/stories.js'
import type { FixtureResponse } from '../../support/upstream-fixtures.js'

const MINUTE_MS = 60_000
const DAY_MS = 24 * HOUR_MS

const numbered = (count: number, name = 'Item') => Array.from({ length: count }, (_, index) => `${name} ${index}`)

const cutOff = completion('{"topics":[', 'length')
const noAnswer = openRouterError(500, 'Internal Server Error')

type Started = Awaited<ReturnType<typeof startStories>>

async function sortedOnce(leftOut: readonly string[] = []): Promise<Started> {
  const stories = await startStories()
  stories.openRouter.sorts(arranging({ Rivers: [['First']] }))
  await stories.subscribe('journal', titled(['First', ...leftOut]))
  await stories.service.wakeStories()
  expect(stories.openRouter.sortings).toHaveLength(1)
  return stories
}

async function fifteenArriveLater(stories: Started): Promise<void> {
  stories.service.clock.advance(MINUTE_MS)
  await stories.subscribe('other', titled(numbered(15)))
}

async function wakeAfter({ service, openRouter }: Started, milliseconds: number): Promise<number> {
  service.clock.advance(milliseconds)
  await service.wakeStories()
  return openRouter.sortings.length
}

describe('the sorting request', () => {
  it('carries every entry, oldest first, and the settings it was tested with, and no Topics at first', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter.answers((asked) =>
      asked.messages[1].content.startsWith('Title: Depths') ? gistAnswer('Argues.') : gistAnswer(''),
    )
    await subscribe('journal', [
      ...titled(['Depths'], 1),
      ...titled(['Shallows "quoted"'], 3),
      { guid: 'untitled', hoursAgo: 4 },
    ])

    await service.wakeStories()

    expect(openRouter.sortings).toEqual([
      {
        model: DEFAULT_MODEL,
        messages: [
          { role: 'system', content: SORT_PROMPT },
          {
            role: 'user',
            content: [
              'CURRENT TOPICS',
              '(none yet)',
              '',
              'ITEMS (3)',
              '{"id":3,"title":"Untitled","feed":"journal","rhythm":"monthly"}',
              `{"id":2,"title":"Shallows \\"quoted\\"","feed":"journal","rhythm":"monthly","note":"${`Shallows \\"quoted\\" ${'The survey crew measured the river at dawn and wrote the depth down. '.repeat(10).trim()}`.slice(0, 179)}..."}`,
              '{"id":1,"title":"Depths","feed":"journal","rhythm":"monthly","note":"Argues."}',
            ].join('\n'),
          },
        ],
        reasoning: { effort: 'max' },
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'sorting',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                overview: { type: 'string' },
                topics: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      name: { type: 'string' },
                      briefing: { type: 'string' },
                      items: { type: 'array', items: { type: 'integer' } },
                    },
                    required: ['id', 'name', 'briefing', 'items'],
                    additionalProperties: false,
                  },
                },
                developing: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      sentence: { type: 'string' },
                      items: { type: 'array', items: { type: 'integer' } },
                    },
                    required: ['sentence', 'items'],
                    additionalProperties: false,
                  },
                },
                standouts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      itemId: { type: 'integer' },
                      note: { type: 'string' },
                    },
                    required: ['itemId', 'note'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['overview', 'topics', 'developing', 'standouts'],
              additionalProperties: false,
            },
          },
        },
        max_tokens: 64_000,
        provider: { require_parameters: true, data_collection: 'deny' },
      },
    ])
  })

  it('includes reader priorities and falls back to trimmed non-Comments summary when an item has no Gist', async () => {
    const { service, openRouter, user, subscribe } = await startStories()
    openRouter.answers(gistAnswer(''))
    const saved = await user.put('/api/settings/stories-priorities', {
      priorities: '  Prioritize systems engineering and longform essays.  ',
    })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ priorities: 'Prioritize systems engineering and longform essays.' })

    await subscribe('journal', [
      { guid: 'a', title: 'With summary', summary: 'Short publisher excerpt.' },
      { guid: 'b', title: 'Aggregator item', summary: 'Comments' },
    ])

    await service.wakeStories()

    const prompt = openRouter.sortings[0]!.messages[1].content
    expect(prompt).toContain('READER PRIORITIES\nPrioritize systems engineering and longform essays.\n\nCURRENT TOPICS')
    expect(itemsAsked(openRouter.sortings[0]!)).toMatchObject([
      { title: 'With summary', note: 'Short publisher excerpt.' },
      { title: 'Aggregator item' },
    ])
    expect(itemsAsked(openRouter.sortings[0]!)[1]?.note).toBeUndefined()
  })

  it('names the Topics that hold an entry still in the window, and where each old entry is', async () => {
    const { service, openRouter, subscribe } = await startStories()
    openRouter
      .answers(gistAnswer(''))
      .sorts(arranging({ Ageing: [['Old']], Rivers: [['Depths'], ['Shallows']], Maths: [['Primes']] }))
    await subscribe('journal', [...titled(['Old'], 35), ...titled(['Depths', 'Shallows', 'Primes'], 2)])
    await service.wakeStories()

    service.clock.advance(6 * HOUR_MS)
    await subscribe('other', titled(numbered(15), 1))
    await service.wakeStories()

    const [, second] = openRouter.sortings
    const [topics] = second!.messages[1].content.split('\n\n')
    expect(topics).toBe('CURRENT TOPICS\nt2 "Rivers" (2 items)\nt3 "Maths" (1 items)')
    const items = itemsAsked(second!)
    expect(items.slice(0, 4).map(({ title, topic }) => [title, topic])).toEqual([
      ['Depths', 't2'],
      ['Shallows', 't2'],
      ['Primes', 't3'],
      ['Item 0', undefined],
    ])
    expect(items).toHaveLength(18)
  })

  it('uses the stored sorting effort, and leaves reasoning out when there is none', async () => {
    const { service, openRouter, subscribe } = await startStories()
    service.database.$client.exec('UPDATE model_access SET sorting_effort = NULL')
    await subscribe('journal', titled(['First']))

    await service.wakeStories()

    expect(openRouter.sortings).toHaveLength(1)
    expect(openRouter.sortings[0]).not.toHaveProperty('reasoning')
  })

  it('is sent after every Gist of the pass has been answered', async () => {
    const { service, openRouter, subscribe } = await startStories()
    const held = Promise.withResolvers<void>()
    openRouter.answers({ ...gistAnswer('Argues.'), heldUntil: held.promise })
    await subscribe('journal', titled(['First', 'Second']))

    const pass = service.wakeStories()
    await expect.poll(() => openRouter.asked.length).toBe(2)
    expect(openRouter.sortings).toEqual([])
    held.resolve()
    await pass

    expect(itemsAsked(openRouter.sortings[0]!).map(({ note }) => note)).toEqual(['Argues.', 'Argues.'])
  })
})

describe('an answer to sorting', () => {
  const TITLES = ['One', 'Two', 'Three']
  const everyTitle = (stories: Awaited<ReturnType<Started['open']>>) =>
    [...stories.notYetSorted, ...stories.topics.flatMap((topic) => topic.stories.flatMap(({ entries }) => entries))]
      .map(({ title }) => title)
      .sort()

  it.each<[string, Parameters<Started['openRouter']['sorts']>[0], number]>([
    ['normal', arranging({ Rivers: [['One', 'Two']], Maths: [['Three']] }), 0],
    ['partial', arranging({ Rivers: [['One']] }), 2],
    [
      'repeated',
      arranging({
        Rivers: [
          ['One', 'One'],
          ['One', 'Two'],
        ],
        Maths: [['Two', 'Three']],
      }),
      0,
    ],
    ['invented', arranging({ Rivers: [['One', 'Nobody'], ['Nothing']] }), 2],
    ['empty', sortingAnswer({ topics: [] }), 3],
    ['malformed', completion('{"topics":"none"}'), 3],
    ['cut-off', cutOff, 3],
  ])('that is %s leaves every entry on the page exactly once', async (_, answer, unsorted) => {
    const { service, openRouter, subscribe, open } = await startStories()
    openRouter.sorts(answer)
    await subscribe('journal', titled(TITLES))

    await service.wakeStories()

    const stories = await open()
    expect(everyTitle(stories)).toEqual([...TITLES].sort())
    expect(stories.notYetSorted).toHaveLength(unsorted)
  })

  it.each<[string, FixtureResponse]>([
    ['is cut off', cutOff],
    ['places nothing', sortingAnswer({ topics: [] })],
    ['is an error', noAnswer],
    ['refuses the key', openRouterError(401, 'No')],
    ['is not a completion', answered({ id: 'gen-1' })],
  ])('that %s leaves the old arrangement exactly as it was', async (_, answer) => {
    const stories = await sortedOnce()
    const before = await stories.open()
    stories.openRouter.sorts(answer)
    await fifteenArriveLater(stories)

    expect(await wakeAfter(stories, HOUR_MS)).toBe(2)

    const after = await stories.open()
    expect(after.topics).toEqual(before.topics)
    expect(after.sortedAt).toEqual(before.sortedAt)
    expect(after.failure).not.toBeNull()
  })

  it('that cannot be stored whole is not stored at all', async () => {
    const stories = await sortedOnce()
    const before = await stories.open()
    stories.openRouter.sorts(arranging({ Maths: [['Item 0'], ['Item 1']] }))
    await fifteenArriveLater(stories)
    stories.service.database.$client.exec(
      `CREATE TRIGGER refuse BEFORE INSERT ON story_placements
       WHEN new.feed_item_id = (SELECT id FROM feed_items WHERE title = 'Item 1')
       BEGIN SELECT RAISE(ABORT, 'disk trouble'); END`,
    )

    expect(await wakeAfter(stories, HOUR_MS)).toBe(2)

    expect((await stories.open()).topics).toEqual(before.topics)
    expect(await wakeAfter(stories, MINUTE_MS)).toBe(2)
  })

  it('skips a Feed Item deleted while the model was answering', async () => {
    const { service, openRouter, subscribe, open } = await startStories()
    const arrange = arranging({ Rivers: [['One', 'Two']], Maths: [['Three']] })
    openRouter.sorts((asked) => {
      service.database.$client.exec(`DELETE FROM feed_items WHERE title IN ('Two', 'Three')`)
      return arrange(asked)
    })
    await subscribe('journal', titled(TITLES))

    await service.wakeStories()

    const stories = await open()
    expect(shapeOf(stories)).toEqual({ topics: [['Rivers', [['One']]]], notYetSorted: [] })
    expect(stories.failure).toBeNull()
    expect(service.database.$client.prepare('SELECT name FROM topics').all()).toEqual([{ name: 'Rivers' }])
    expect(service.logs.filter(({ level }) => level === 'error')).toEqual([])
  })

  it('replaces the whole arrangement, Stories and empty Topics included', async () => {
    const stories = await sortedOnce()
    stories.openRouter.sorts(arranging({ Maths: [['Item 0']] }))
    await fifteenArriveLater(stories)

    await wakeAfter(stories, HOUR_MS)

    const page = await stories.open()
    expect(shapeOf(page).topics).toEqual([['Maths', [['Item 0']]]])
    expect(page.notYetSorted).toHaveLength(15)
    expect(stories.service.database.$client.prepare('SELECT name FROM topics').all()).toEqual([{ name: 'Maths' }])
    expect(stories.service.database.$client.prepare('SELECT * FROM stories').all()).toHaveLength(1)
  })

  it('is lost to a crash without touching the arrangement, and is not asked for again within the hour', async () => {
    const stories = await sortedOnce()
    const before = await stories.open()
    stories.openRouter.sorts({ ...sortingAnswer({ topics: [] }), heldUntil: new Promise(() => {}) })
    await fifteenArriveLater(stories)
    stories.service.clock.advance(HOUR_MS)
    const pass = stories.service.wakeStories()
    await expect.poll(() => stories.openRouter.sortings.length).toBe(2)

    await stories.service.restart()
    await pass
    stories.openRouter.sorts(arranging({ Rivers: [['First']] }))

    const after = await stories.open()
    expect(after.topics).toEqual(before.topics)
    expect(after.failure).toBeNull()
    expect(await wakeAfter(stories, HOUR_MS - 1)).toBe(2)
    expect(await wakeAfter(stories, 1)).toBe(3)
  })
})

describe('Topics from one sort to the next', () => {
  it('keep their name and place when returned, merge by name, and come last when new', async () => {
    const stories = await startStories()
    stories.openRouter.sorts(arranging({ Rivers: [['First']], Maths: [['Second']] }))
    await stories.subscribe('journal', titled(['First', 'Second']))
    await stories.service.wakeStories()
    const before = await stories.open()

    stories.openRouter.sorts((asked) => {
      const id = new Map(itemsAsked(asked).map((item) => [item.title, item.id]))
      const maths = currentKeyOf(asked, 'Maths')!
      return sortingAnswer({
        topics: [
          { id: 'a', name: 'Astronomy', items: [id.get('Item 0')!] },
          { id: maths, name: 'Mathematics', items: [id.get('Second')!] },
          { id: 'b', name: 'RIVERS', items: [id.get('First')!, id.get('Item 1')!] },
        ],
      })
    })
    await fifteenArriveLater(stories)
    await wakeAfter(stories, HOUR_MS)

    const after = await stories.open()
    expect(after.topics.map(({ name }) => name)).toEqual(['Rivers', 'Maths', 'Astronomy'])
    expect(after.topics.slice(0, 2).map(({ topicId }) => topicId)).toEqual(before.topics.map(({ topicId }) => topicId))
  })

  it('never reuse the ID of a Topic that went', async () => {
    const stories = await startStories()
    stories.openRouter.sorts(arranging({ Rivers: [['First']], Maths: [['Second']] }))
    await stories.subscribe('journal', titled(['First', 'Second']))
    await stories.service.wakeStories()
    const [, maths] = (await stories.open()).topics

    stories.openRouter.sorts(arranging({ Rivers: [['First']], Astronomy: [['Item 0']] }))
    await fifteenArriveLater(stories)
    await wakeAfter(stories, HOUR_MS)

    expect((await stories.open()).topics[1]?.topicId).toBeGreaterThan(maths!.topicId)
  })
})

describe('when it sorts', () => {
  it('sorts nothing without an entry, and one entry at once if nothing was ever sorted', async () => {
    const stories = await startStories()
    expect(await wakeAfter(stories, 0)).toBe(0)

    await stories.subscribe('journal', titled(['First']))
    expect(await wakeAfter(stories, 0)).toBe(1)
  })

  it('sorts at 15 arrivals, not at 14', async () => {
    const stories = await sortedOnce()
    stories.service.clock.advance(HOUR_MS)
    await stories.subscribe('other', titled(numbered(14)))
    expect(await wakeAfter(stories, 0)).toBe(1)

    await stories.subscribe('third', titled(['Fifteenth']))
    expect(await wakeAfter(stories, 0)).toBe(2)
  })

  it('sorts once an entry has waited 6 hours since it was first seen, not before', async () => {
    const stories = await sortedOnce()
    stories.service.clock.advance(HOUR_MS)
    await stories.subscribe('other', titled(['Late']))

    expect(await wakeAfter(stories, 6 * HOUR_MS - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it('never sorts within an hour of the last attempt, however many arrive', async () => {
    const stories = await sortedOnce()
    stories.service.clock.advance(MINUTE_MS)
    await stories.subscribe('other', titled(numbered(20)))

    expect(await wakeAfter(stories, HOUR_MS - MINUTE_MS - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it('counts entries the model left out as waiting from that sort, and never toward the 15', async () => {
    const stories = await sortedOnce(numbered(20, 'Left out'))
    stories.service.clock.advance(HOUR_MS)
    await stories.subscribe('other', titled(numbered(14)))
    expect(await wakeAfter(stories, 0)).toBe(1)

    expect(await wakeAfter(stories, 5 * HOUR_MS - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it('starts a left-out entry’s wait at the sort, however long ago it was first seen', async () => {
    const stories = await startStories()
    stories.openRouter.sorts(arranging({ Rivers: [['First']] }))
    await stories.subscribe('journal', titled(['First', 'Left out']))
    expect(await wakeAfter(stories, 5 * HOUR_MS)).toBe(1)

    expect(await wakeAfter(stories, 6 * HOUR_MS - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it('never sorts again for nothing new', async () => {
    const stories = await sortedOnce()
    expect(await wakeAfter(stories, 12 * HOUR_MS)).toBe(1)
  })

  it('counts from when the last sort was sent, so an entry seen while it was answered counts as an arrival', async () => {
    const stories = await startStories()
    const held = Promise.withResolvers<void>()
    const arrange = arranging({ Rivers: [['First']] })
    stories.openRouter.sorts((asked) => ({ ...arrange(asked), heldUntil: held.promise }))
    await stories.subscribe('journal', titled(['First']))
    const pass = stories.service.wakeStories()
    await expect.poll(() => stories.openRouter.sortings.length).toBe(1)
    stories.service.clock.advance(MINUTE_MS)
    await stories.subscribe('other', titled(numbered(15)))
    stories.service.clock.advance(MINUTE_MS)
    held.resolve()
    await pass

    expect((await stories.open()).sortedAt?.displayTime).toBe('09:02')
    expect(await wakeAfter(stories, 58 * MINUTE_MS - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it.each([
    ['an hour after no answer', noAnswer, HOUR_MS],
    ['6 hours after a paid answer that was cut off', cutOff, 6 * HOUR_MS],
    ['6 hours after a paid answer that placed nothing', sortingAnswer({ topics: [] }), 6 * HOUR_MS],
  ])('tries again %s, not before', async (_, answer, wait) => {
    const stories = await startStories()
    stories.openRouter.sorts(answer)
    await stories.subscribe('journal', titled(numbered(20)))

    expect(await wakeAfter(stories, 0)).toBe(1)
    expect(await wakeAfter(stories, wait - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it('starts nothing when the page is opened', async () => {
    const { service, subscribe, open } = await startStories({ stories: { nudges: true } })
    await subscribe('journal', titled(numbered(20)))
    const sent = service.upstream.requests.length

    await open()
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(service.upstream.requests).toHaveLength(sent)
  })
})

describe('Stories left unopened', () => {
  async function unopenedFor(milliseconds: number) {
    const stories = await startStories()
    stories.service.clock.advance(milliseconds)
    await stories.user.signIn()
    await stories.subscribe('journal', titled(['First']))
    await stories.service.wakeStories()
    return stories
  }

  it('still sorts just short of 7 days', async () => {
    expect((await unopenedFor(7 * DAY_MS - 1)).openRouter.sortings).toHaveLength(1)
  })

  it('sends nothing at 7 days, and carries on at the next wake once opened', async () => {
    const { service, openRouter, open } = await unopenedFor(7 * DAY_MS)
    expect([...openRouter.asked, ...openRouter.sortings]).toEqual([])

    await open()
    expect([...openRouter.asked, ...openRouter.sortings]).toEqual([])
    await service.wakeStories()
    expect(openRouter.asked).toHaveLength(1)
    expect(openRouter.sortings).toHaveLength(1)
  })

  it('carries on once a key is saved', async () => {
    const { service, openRouter, saveKey } = await unopenedFor(7 * DAY_MS)

    await saveKey()
    await service.wakeStories()

    expect(openRouter.sortings).toHaveLength(1)
  })

  it('counts an opening from before a restart', async () => {
    const stories = await startStories()
    stories.service.clock.advance(6 * DAY_MS)
    await stories.open()
    await stories.service.restart()
    stories.service.clock.advance(6 * DAY_MS)
    await stories.user.signIn()
    await stories.subscribe('journal', titled(['First']))

    expect(await wakeAfter(stories, 0)).toBe(1)
  })
})

describe('a failure shown on the page', () => {
  const ACCOUNT = [
    [401, 'key-refused'],
    [402, 'out-of-credits'],
    [404, 'model-unavailable'],
  ] as const

  it.each(ACCOUNT)(
    '%i from a Gist shows, holds back sorting for an hour, and clears once answered',
    async (code, failure) => {
      const stories = await startStories()
      stories.openRouter.answers(openRouterError(code, 'No'))
      await stories.subscribe('journal', titled(['First']))
      await stories.service.wakeStories()
      expect((await stories.open()).failure?.reason).toBe(failure)

      await stories.service.restart()
      expect((await stories.open()).failure?.reason).toBe(failure)
      stories.openRouter.answers(gistAnswer('Argues.'))
      expect(await wakeAfter(stories, HOUR_MS - 1)).toBe(0)
      expect(stories.openRouter.asked).toHaveLength(1)

      stories.openRouter.sorts(noAnswer)
      expect(await wakeAfter(stories, 1)).toBe(1)
      expect((await stories.open()).failure?.reason).toBe('no-answer')
    },
  )

  it.each(ACCOUNT)('%i from sorting shows, survives a restart, and holds back Gists too', async (code, failure) => {
    const stories = await startStories()
    stories.openRouter.sorts(openRouterError(code, 'No'))
    await stories.subscribe('journal', titled(['First']))
    await stories.service.wakeStories()
    await stories.service.restart()
    expect((await stories.open()).failure?.reason).toBe(failure)

    await stories.subscribe('other', titled(['Second']))
    await wakeAfter(stories, HOUR_MS - 1)
    expect(stories.openRouter.asked).toHaveLength(1)
    expect(stories.openRouter.sortings).toHaveLength(1)

    stories.openRouter.sorts(arranging({ Rivers: [['First']] }))
    expect(await wakeAfter(stories, 1)).toBe(2)
    expect((await stories.open()).failure).toBeNull()
  })

  it.each([
    ['a sorting that succeeds', arranging({ Rivers: [['First']] }), null],
    ['a sorting that is unusable', cutOff, 'unusable-answer'],
  ])('of the account clears with %s, with no Gist to answer', async (_, answer, shown) => {
    const stories = await startStories()
    stories.openRouter.sorts(openRouterError(402, 'No credits'))
    await stories.subscribe('journal', titled(['First']))
    await stories.service.wakeStories()
    expect((await stories.open()).failure?.reason).toBe('out-of-credits')

    stories.openRouter.sorts(answer)
    expect(await wakeAfter(stories, HOUR_MS)).toBe(2)

    expect(stories.openRouter.asked).toHaveLength(1)
    expect((await stories.open()).failure?.reason ?? null).toBe(shown)
  })

  it.each([
    ['no-answer', noAnswer, HOUR_MS],
    ['unusable-answer', cutOff, 6 * HOUR_MS],
  ])('%s shows through a restart and an answered Gist, until a sort succeeds', async (failure, answer, wait) => {
    const stories = await startStories()
    stories.openRouter.sorts(answer)
    await stories.subscribe('journal', titled(['First']))
    await stories.service.wakeStories()
    await stories.service.restart()
    await stories.subscribe('other', titled(['Second']))
    await wakeAfter(stories, MINUTE_MS)
    expect(stories.openRouter.asked).toHaveLength(2)
    expect((await stories.open()).failure?.reason).toBe(failure)

    stories.openRouter.sorts(arranging({ Rivers: [['First']] }))
    expect(await wakeAfter(stories, wait)).toBe(2)
    expect((await stories.open()).failure).toBeNull()
  })

  it.each([
    ['no answer', noAnswer, HOUR_MS, '10:00'],
    ['an unusable answer', cutOff, 6 * HOUR_MS, '15:00'],
    ['an account failure', openRouterError(402, 'No credits'), HOUR_MS, '10:00'],
  ])('after %s names when sorting may be tried again, until that passes', async (_, answer, wait, displayTime) => {
    const stories = await startStories()
    stories.openRouter.sorts(answer)
    await stories.subscribe('journal', titled(['First']))
    await stories.service.wakeStories()

    stories.service.clock.advance(wait - 1)
    await stories.user.signIn()
    expect((await stories.open()).failure?.retryAfter).toEqual({ date: '2026-08-08', displayTime })
    stories.service.clock.advance(1)
    expect((await stories.open()).failure).toMatchObject({ retryAfter: null })
  })

  it.each([
    ['an account failure', openRouterError(402, 'No credits')],
    ['no answer', noAnswer],
    ['an unusable answer', cutOff],
  ])('of %s is forgotten once a key is saved, and the new key sorts at once', async (_, answer) => {
    const stories = await startStories()
    stories.openRouter.sorts(answer)
    await stories.subscribe('journal', titled(['First']))
    await stories.service.wakeStories()
    expect((await stories.open()).failure).not.toBeNull()

    await stories.saveKey()

    expect((await stories.open()).failure).toBeNull()
    expect(await wakeAfter(stories, 0)).toBe(2)
  })

  it('leaves the hour after a successful sort in force when a key is saved', async () => {
    const stories = await sortedOnce()
    stories.service.clock.advance(MINUTE_MS)
    await stories.subscribe('other', titled(numbered(15)))

    await stories.saveKey()

    expect(await wakeAfter(stories, HOUR_MS - MINUTE_MS - 1)).toBe(1)
    expect(await wakeAfter(stories, 1)).toBe(2)
  })

  it('is not one of a key replaced while it was being asked', async () => {
    const stories = await startStories()
    const held = Promise.withResolvers<void>()
    stories.openRouter.sorts({ ...openRouterError(401, 'No'), heldUntil: held.promise })
    await stories.subscribe('journal', titled(['First']))
    const pass = stories.service.wakeStories()
    await expect.poll(() => stories.openRouter.sortings.length).toBe(1)
    await stories.saveKey()
    held.resolve()
    await pass

    expect((await stories.open()).failure).toBeNull()
    stories.openRouter.sorts(arranging({ Rivers: [['First']] }))
    expect(await wakeAfter(stories, 0)).toBe(2)
  })

  it('is never that of a single Gist', async () => {
    const stories = await startStories()
    stories.openRouter.answers(noAnswer)
    await stories.subscribe('journal', titled(['First']))

    await stories.service.wakeStories()

    expect((await stories.open()).failure).toBeNull()
  })
})

describe('what sorting leaves behind', () => {
  it('sends nothing once the key is removed, and keeps the arrangement for the next one', async () => {
    const stories = await sortedOnce()
    const before = await stories.open()
    await stories.user.delete(MODEL_ACCESS_PATH)
    expect(await (await stories.user.get('/api/stories')).json()).toEqual({ kind: 'unconfigured' })
    await stories.subscribe('other', titled(numbered(15)))
    expect(await wakeAfter(stories, HOUR_MS)).toBe(1)

    await stories.saveKey()
    expect((await stories.open()).topics).toEqual(before.topics)
  })

  it('is no title, Gist, Topic name, sentence or key in any log record, and none of it in the JSON export', async () => {
    const { service, openRouter, user, subscribe, open } = await startStories()
    openRouter
      .answers(gistAnswer('secret-gist'))
      .sorts(arranging({ 'Secret-topic': [['Secret-title A', 'Secret-title B']] }, 'secret-sentence'))
    await subscribe('journal', titled(['Secret-title A']))
    await subscribe('other', titled(['Secret-title B']))
    await service.wakeStories()
    expect((await open()).topics[0]?.stories[0]?.sentence).toBe('secret-sentence')

    for (const answer of [completion('Secret-topic, not JSON'), openRouterError(500, 'secret-sentence')]) {
      openRouter.sorts(answer)
      service.clock.advance(6 * HOUR_MS)
      await subscribe(`feed-${service.clock.now().getTime()}`, titled(numbered(15, 'Secret-title')))
      await service.wakeStories()
    }
    expect(openRouter.sortings).toHaveLength(3)

    const logs = JSON.stringify(service.logs)
    expect(logs).toContain('stories.sorted')
    for (const secret of ['Secret-title', 'secret-gist', 'Secret-topic', 'secret-sentence', STORIES_KEY]) {
      expect(logs).not.toContain(secret)
    }
    const exported = await (await user.get('/api/export')).text()
    expect(exported).toContain('Secret-title A')
    for (const secret of ['secret-gist', 'Secret-topic', 'secret-sentence', STORIES_KEY]) {
      expect(exported).not.toContain(secret)
    }
  })
})
