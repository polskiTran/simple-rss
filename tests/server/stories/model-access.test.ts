import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL, modelAccessSchema } from '../../../src/shared/api.js'
import type { UpstreamFixtures } from '../../support/upstream-fixtures.js'
import { claimedDevice, Device } from '../../support/device.js'
import {
  answered,
  FakeOpenRouter,
  HELIUM,
  KEY_CHECK_URL,
  modelCheckUrl,
  openRouterError,
} from '../../support/fake-openrouter.js'
import { startTestService, type TestService } from '../../support/service-harness.js'

const PATH = '/api/settings/model-access'
const KEY = 'sk-or-v1-first-key-4f2a'
const OTHER_KEY = 'sk-or-v1-other-key-9c1d'
const OTHER_MODEL = 'publisher/other-model'

const UNCONFIGURED = { kind: 'unconfigured' }
const HELD = { kind: 'configured', keyEnding: '4f2a', model: DEFAULT_MODEL }

async function start() {
  const service = await startTestService()
  const openRouter = new FakeOpenRouter(service.upstream).issue(KEY).offer(DEFAULT_MODEL)
  const user = await claimedDevice(service)
  return { service, openRouter, user }
}

async function startConfigured() {
  const started = await start()
  expect((await started.user.put(PATH, { key: KEY, model: DEFAULT_MODEL })).status).toBe(200)
  return started
}

async function shown(user: Device) {
  return modelAccessSchema.parse(await (await user.get(PATH)).json())
}

function storedRows(service: TestService) {
  return service.database.$client.prepare('SELECT * FROM model_access').all()
}

const STORED = { id: 1, key: KEY, model: DEFAULT_MODEL, gist_effort: 'none', sorting_effort: 'max' }

interface Refusal {
  readonly name: string
  readonly arrange: (upstream: UpstreamFixtures, openRouter: FakeOpenRouter) => void
  readonly status: number
  readonly code: string
}

const refusedKey = openRouterError(401, 'No cookie auth credentials found')
const unknownModel = openRouterError(404, `Model not found: ${OTHER_MODEL}`)
const withoutStructuredOutputs = answered({
  data: { ...HELIUM, supported_parameters: ['max_tokens', 'response_format'] },
})

const REFUSALS: readonly Refusal[] = [
  {
    name: 'a refused key',
    arrange: (_, openRouter) => openRouter.revoke(OTHER_KEY),
    status: 422,
    code: 'model_key_refused',
  },
  {
    name: 'a refused key reported inside a 200',
    arrange: (upstream) => upstream.stub(KEY_CHECK_URL, openRouterError(401, 'No auth credentials found', 200)),
    status: 422,
    code: 'model_key_refused',
  },
  {
    name: 'a refused key together with an unknown model',
    arrange: (upstream) => upstream.stub(KEY_CHECK_URL, refusedKey).stub(modelCheckUrl(OTHER_MODEL), unknownModel),
    status: 422,
    code: 'model_key_refused',
  },
  {
    name: 'an unknown model',
    arrange: (_, openRouter) => openRouter.lack(OTHER_MODEL),
    status: 422,
    code: 'model_not_found',
  },
  {
    name: 'an unknown model reported inside a 200',
    arrange: (upstream) => upstream.stub(modelCheckUrl(OTHER_MODEL), openRouterError(404, 'Model not found', 200)),
    status: 422,
    code: 'model_not_found',
  },
  {
    name: 'a model without structured outputs',
    arrange: (upstream) => upstream.stub(modelCheckUrl(OTHER_MODEL), withoutStructuredOutputs),
    status: 422,
    code: 'model_unsuitable',
  },
  ...[KEY_CHECK_URL, modelCheckUrl(OTHER_MODEL)].flatMap((url): Refusal[] => {
    const check = url === KEY_CHECK_URL ? 'key' : 'model'
    const unanswered = { status: 502, code: 'openrouter_no_answer' }
    return [
      {
        name: `a failing ${check} check`,
        arrange: (upstream) => upstream.stub(url, openRouterError(500, 'Internal Server Error')),
        ...unanswered,
      },
      {
        name: `a ${check} check that breaks off`,
        arrange: (upstream) =>
          upstream.stubDynamic(url, () => {
            throw new Error('socket closed')
          }),
        ...unanswered,
      },
      {
        name: `a ${check} check that answers 200 with another shape`,
        arrange: (upstream) => upstream.stub(url, answered({ data: 'surprise' })),
        ...unanswered,
      },
      {
        name: `a ${check} check that answers 200 with broken JSON`,
        arrange: (upstream) =>
          upstream.stub(url, { headers: { 'content-type': 'application/json' }, body: '{"data":' }),
        ...unanswered,
      },
      {
        name: `a ${check} check that answers 200 with an error beside its data`,
        arrange: (upstream) =>
          upstream.stub(url, answered({ data: HELIUM, error: { message: 'Provider error', code: 503 } })),
        ...unanswered,
      },
    ]
  }),
]

describe('saving an OpenRouter key and model', () => {
  it('checks both at OpenRouter with the key, then shows only the key’s ending and the model', async () => {
    const { service, user } = await start()
    expect(await shown(user)).toEqual(UNCONFIGURED)

    const saved = await user.put(PATH, { key: `  ${KEY}\n`, model: ` ${DEFAULT_MODEL} ` })

    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual(HELD)
    expect(await shown(user)).toEqual(HELD)
    expect(storedRows(service)).toEqual([STORED])
    expect(service.upstream.requests.map(({ method, url, headers }) => [method, url, headers.authorization])).toEqual([
      ['GET', KEY_CHECK_URL, `Bearer ${KEY}`],
      ['GET', modelCheckUrl(DEFAULT_MODEL), `Bearer ${KEY}`],
    ])
  })

  it.each(REFUSALS)('saves nothing for $name, and says which it was', async ({ arrange, status, code }) => {
    const { service, openRouter, user } = await start()
    openRouter.issue(OTHER_KEY).offer(OTHER_MODEL)
    arrange(service.upstream, openRouter)

    const refused = await user.put(PATH, { key: OTHER_KEY, model: OTHER_MODEL })

    expect(refused.status).toBe(status)
    expect(await refused.json()).toMatchObject({ error: { code } })
    expect(storedRows(service)).toEqual([])
  })

  it.each(REFUSALS)('leaves the earlier key and model in place for $name', async ({ arrange, code }) => {
    const { service, openRouter, user } = await startConfigured()
    openRouter.issue(OTHER_KEY).offer(OTHER_MODEL)
    arrange(service.upstream, openRouter)

    const refused = await user.put(PATH, { key: OTHER_KEY, model: OTHER_MODEL })

    expect(await refused.json()).toMatchObject({ error: { code } })
    expect(storedRows(service)).toEqual([STORED])
  })

  it.each([
    'gemini-helium',
    'google/',
    '/gemini-helium',
    'google/gemini/helium',
    '../key',
    'google/..',
    './gemini-helium',
    'google/%2e%2e',
    'google/gemini helium',
    'google/gemini-helium?x=1',
    'google/gemini-helium#x',
    'google/gemini-helium:',
    'https://openrouter.ai/google/gemini-helium',
    'google/gémini',
    '',
  ])('refuses the model ID %j before any request', async (model) => {
    const { service, user } = await start()

    const refused = await user.put(PATH, { key: KEY, model })

    expect(refused.status).toBe(400)
    expect(await refused.json()).toMatchObject({ error: { code: 'invalid_model_id' } })
    expect(service.upstream.requests).toEqual([])
  })

  it.each(['~google/gemini-helium-latest', 'google/gemini-helium:batch', 'z-ai/glm-5.3'])(
    'accepts the model ID %s',
    async (model) => {
      const { openRouter, user } = await start()
      openRouter.offer(model)

      expect((await user.put(PATH, { key: KEY, model })).status).toBe(200)
      expect(await shown(user)).toEqual({ ...HELD, model })
    },
  )

  it.each(['sk-or two', 'sk-or\ntwo', 'sk-or\ttwo', 'sk-or-é', '   ', ''])(
    'refuses the key %j before any request, saying what a key can hold',
    async (key) => {
      const { service, user } = await start()

      const refused = await user.put(PATH, { key, model: DEFAULT_MODEL })

      expect(refused.status).toBe(400)
      expect(await refused.json()).toEqual({
        error: { code: 'invalid_model_key', message: expect.stringContaining('spaces') },
      })
      expect(service.upstream.requests).toEqual([])
    },
  )
})

describe('changing only the model', () => {
  it('checks the stored key again and keeps it', async () => {
    const { service, openRouter, user } = await startConfigured()
    openRouter.offer(OTHER_MODEL, ['structured_outputs'])

    const saved = await user.put(PATH, { model: OTHER_MODEL })

    expect(await saved.json()).toEqual({ ...HELD, model: OTHER_MODEL })
    expect(service.upstream.requestsTo(KEY_CHECK_URL)).toHaveLength(2)
    expect(storedRows(service)).toEqual([
      { id: 1, key: KEY, model: OTHER_MODEL, gist_effort: null, sorting_effort: null },
    ])
  })

  it('says so when OpenRouter now refuses the stored key', async () => {
    const { service, openRouter, user } = await startConfigured()
    openRouter.offer(OTHER_MODEL).revoke(KEY)

    const refused = await user.put(PATH, { model: OTHER_MODEL })

    expect(await refused.json()).toMatchObject({ error: { code: 'model_key_refused' } })
    expect(storedRows(service)).toEqual([STORED])
  })

  it('is refused before any request when no key is stored', async () => {
    const { service, user } = await start()

    const refused = await user.put(PATH, { model: DEFAULT_MODEL })

    expect(refused.status).toBe(400)
    expect(await refused.json()).toMatchObject({ error: { code: 'model_key_required' } })
    expect(service.upstream.requests).toEqual([])
  })

  it('never brings back a key removed while the model was being checked', async () => {
    const { service, user } = await startConfigured()
    service.upstream.stub(modelCheckUrl(OTHER_MODEL), { ...answered({ data: HELIUM }), delayMs: 150 })

    const saving = user.put(PATH, { model: OTHER_MODEL })
    await expect.poll(() => service.upstream.requestsTo(modelCheckUrl(OTHER_MODEL)).length).toBe(1)
    await user.delete(PATH)

    expect(await (await saving).json()).toMatchObject({ error: { code: 'model_key_required' } })
    expect(storedRows(service)).toEqual([])
  })

  it('never pairs the model with a key stored since the check began', async () => {
    const { service, user } = await startConfigured()
    service.upstream.stub(modelCheckUrl(OTHER_MODEL), { ...answered({ data: HELIUM }), delayMs: 150 })

    const saving = user.put(PATH, { model: OTHER_MODEL })
    await expect.poll(() => service.upstream.requestsTo(modelCheckUrl(OTHER_MODEL)).length).toBe(1)
    service.database.$client.prepare('UPDATE model_access SET key = ?').run(OTHER_KEY)

    expect((await saving).status).toBe(400)
    expect(storedRows(service)).toEqual([{ ...STORED, key: OTHER_KEY }])
  })
})

describe('the stored key', () => {
  it('survives a restart', async () => {
    const { service, user } = await startConfigured()

    await service.restart()

    expect(await shown(user)).toEqual(HELD)
    expect(storedRows(service)).toEqual([STORED])
  })

  it('is deleted by Remove, which can be repeated', async () => {
    const { service, user } = await startConfigured()

    for (let press = 0; press < 2; press += 1) {
      const removed = await user.delete(PATH)
      expect(removed.status).toBe(200)
      expect(await removed.json()).toEqual(UNCONFIGURED)
    }

    expect(await shown(user)).toEqual(UNCONFIGURED)
    expect(storedRows(service)).toEqual([])
  })

  it('cannot be stored without a model, or beside a second one', async () => {
    const { service } = await startConfigured()
    const insert = service.database.$client.prepare('INSERT INTO model_access (id, key, model) VALUES (?, ?, ?)')

    expect(() => insert.run(2, OTHER_KEY, OTHER_MODEL)).toThrow(/CHECK constraint/)
    expect(() => insert.run(1, OTHER_KEY, null)).toThrow(/NOT NULL constraint/)
  })

  it('is out of reach without a session', async () => {
    const { service } = await startConfigured()
    const stranger = new Device(service)

    expect((await stranger.get(PATH)).status).toBe(401)
    expect((await stranger.put(PATH, { key: OTHER_KEY, model: DEFAULT_MODEL })).status).toBe(401)
    expect((await stranger.delete(PATH)).status).toBe(401)
    expect(storedRows(service)).toEqual([STORED])
  })

  it('is in no response, JSON export or log record, on success', async () => {
    const { service, user } = await start()

    const answers = [
      await user.put(PATH, { key: KEY, model: DEFAULT_MODEL }),
      await user.get(PATH),
      await user.put(PATH, { model: DEFAULT_MODEL }),
      await user.get('/api/settings'),
      await user.get('/api/export'),
      await user.delete(PATH),
    ]

    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200, 200])
    const texts = await Promise.all(answers.map((answer) => answer.text()))
    expect(texts.join('\n')).not.toContain(KEY)
    expect(service.logs.length).toBeGreaterThan(0)
    expect(JSON.stringify(service.logs)).not.toContain(KEY)
  })

  it.each([
    ...REFUSALS,
    { name: 'a malformed model ID', arrange: () => {}, model: '../key', code: 'invalid_model_id' },
    { name: 'a malformed key', arrange: () => {}, key: 'sk-or-v1 other-key', code: 'invalid_model_key' },
    {
      name: 'a database that refuses the write',
      arrange: () => {},
      trigger: `CREATE TRIGGER refuse BEFORE INSERT ON model_access BEGIN SELECT RAISE(ABORT, 'disk trouble'); END`,
      code: 'internal_error',
    },
  ] satisfies readonly (Pick<Refusal, 'name' | 'arrange' | 'code'> & {
    key?: string
    model?: string
    trigger?: string
  })[])('is in no response or log record after $name', async (refusal) => {
    const {
      key = OTHER_KEY,
      model = OTHER_MODEL,
      trigger,
    } = { key: undefined, model: undefined, trigger: undefined, ...refusal }
    const { service, openRouter, user } = await start()
    openRouter.issue(OTHER_KEY).offer(OTHER_MODEL)
    refusal.arrange(service.upstream, openRouter)
    if (trigger) service.database.$client.exec(trigger)

    const text = await (await user.put(PATH, { key, model })).text()

    expect(text).toContain(refusal.code)
    expect(text).not.toContain(key)
    expect(JSON.stringify(service.logs)).not.toContain(key)
  })
})

describe('Stories priorities', () => {
  const PRIORITIES = '/api/settings/stories-priorities'

  it('defaults to null, saves trimmed text, clears on blank or null, and refuses over 1,000 characters', async () => {
    const { service, user } = await start()
    expect((await new Device(service).get(PRIORITIES)).status).toBe(401)
    expect(await (await user.get(PRIORITIES)).json()).toEqual({ priorities: null })

    const saved = await user.put(PRIORITIES, { priorities: '  Focus on systems engineering.  ' })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ priorities: 'Focus on systems engineering.' })
    expect(await (await user.get(PRIORITIES)).json()).toEqual({ priorities: 'Focus on systems engineering.' })

    expect(await (await user.put(PRIORITIES, { priorities: '   ' })).json()).toEqual({ priorities: null })
    expect((await user.put(PRIORITIES, { priorities: 'x'.repeat(1_001) })).status).toBe(400)
  })
})
