import { z } from 'zod'
import type { FixtureResponse, UpstreamFixtures } from './upstream-fixtures.js'

export const KEY_CHECK_URL = 'https://openrouter.ai/api/v1/key'

export const COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions'

const askedSchema = z
  .object({
    model: z.string(),
    messages: z.tuple([
      z.object({ role: z.literal('system'), content: z.string() }),
      z.object({ role: z.literal('user'), content: z.string() }),
    ]),
    response_format: z
      .object({ json_schema: z.object({ name: z.enum(['gist', 'sorting']) }).passthrough() })
      .passthrough(),
  })
  .passthrough()

export type AskedCompletion = z.infer<typeof askedSchema>

export function modelCheckUrl(model: string): string {
  return `https://openrouter.ai/api/v1/model/${model}`
}

export const HELIUM = {
  id: 'google/gemini-helium',
  canonical_slug: 'google/gemini-helium-20261218',
  name: 'Google: Gemini Helium',
  context_length: 1_048_576,
  supported_parameters: [
    'include_reasoning',
    'max_tokens',
    'reasoning',
    'reasoning_effort',
    'response_format',
    'seed',
    'stop',
    'structured_outputs',
    'temperature',
    'tool_choice',
    'tools',
    'top_p',
  ],
  reasoning: {
    mandatory: true,
    supported_efforts: ['xhigh', 'high', 'medium', 'low', 'minimal'],
    default_effort: 'medium',
  },
}

export function answered(body: unknown, status = 200): FixtureResponse {
  return { status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

export function openRouterError(code: number, message: string, status = code): FixtureResponse {
  return answered({ error: { message, code } }, status)
}

export function completion(content: unknown, finishReason: string | null = 'stop'): FixtureResponse {
  return answered({
    id: 'gen-1',
    object: 'chat.completion',
    choices: [{ index: 0, finish_reason: finishReason, message: { role: 'assistant', content } }],
  })
}

export function gistAnswer(gist: string): FixtureResponse {
  return completion(JSON.stringify({ gist }))
}

const askedItemSchema = z
  .object({
    id: z.number(),
    topic: z.string().optional(),
    title: z.string(),
    publisher: z.string(),
    gist: z.string().optional(),
  })
  .strict()

export function itemsAsked(asked: AskedCompletion) {
  const [, items = ''] = asked.messages[1].content.split(/^ITEMS \(\d+\)\n/m)
  return items.split('\n').map((line) => askedItemSchema.parse(JSON.parse(line)))
}

export interface SortedStory {
  readonly topic: string
  readonly items: readonly number[]
  readonly sentence?: string
}

export function sortingAnswer(topics: Readonly<Record<string, string>>, stories: readonly SortedStory[]) {
  return completion(
    JSON.stringify({
      topics: Object.entries(topics).map(([id, name]) => ({ id, name })),
      stories: stories.map((story) => ({ sentence: '', ...story })),
    }),
  )
}

export function arranging(
  topics: Readonly<Record<string, readonly (readonly string[])[]>>,
  sentence = '',
): (asked: AskedCompletion) => FixtureResponse {
  return (asked) => {
    const idByTitle = new Map(itemsAsked(asked).map(({ id, title }) => [title, id]))
    const keys = new Map(Object.keys(topics).map((name, index) => [name, currentKeyOf(asked, name) ?? `n${index}`]))
    return sortingAnswer(
      Object.fromEntries([...keys].map(([name, key]) => [key, name])),
      Object.entries(topics).flatMap(([name, stories]) =>
        stories.map((titles) => ({
          topic: keys.get(name) ?? '',
          items: titles.map((title) => idByTitle.get(title) ?? -1),
          sentence,
        })),
      ),
    )
  }
}

export function currentKeyOf(asked: AskedCompletion, name: string): string | undefined {
  return new RegExp(`^(t\\d+) "${name}" \\(`, 'm').exec(asked.messages[1].content)?.[1]
}

type Respond = FixtureResponse | ((asked: AskedCompletion, key: string) => FixtureResponse)

export class FakeOpenRouter {
  readonly #upstream: UpstreamFixtures
  #gistAnswer: Respond = gistAnswer('Argues that rivers rise.')
  #sortingAnswer: Respond = (asked) =>
    sortingAnswer(
      { n1: 'Rivers' },
      itemsAsked(asked).map(({ id }) => ({ topic: 'n1', items: [id] })),
    )
  readonly #keys = new Set<string>()

  constructor(upstream: UpstreamFixtures) {
    this.#upstream = upstream
    upstream.stubDynamic(KEY_CHECK_URL, ({ headers }) =>
      this.#keys.has(headers.authorization?.replace(/^Bearer /, '') ?? '')
        ? answered({ data: { label: 'sk-or-v1-abc...123', limit: null, usage: 0 } })
        : openRouterError(401, 'No cookie auth credentials found'),
    )
    upstream.stubDynamic(COMPLETIONS_URL, ({ body, headers }) => {
      const asked = askedIn(body)
      const respond = kindOf(asked) === 'gist' ? this.#gistAnswer : this.#sortingAnswer
      return typeof respond === 'function'
        ? respond(asked, headers.authorization?.replace(/^Bearer /, '') ?? '')
        : respond
    })
  }

  issue(key: string): this {
    this.#keys.add(key)
    return this
  }

  revoke(key: string): this {
    this.#keys.delete(key)
    return this
  }

  offer(model: string, supportedParameters: readonly string[] = HELIUM.supported_parameters): this {
    this.#upstream.stub(
      modelCheckUrl(model),
      answered({ data: { ...HELIUM, id: model, supported_parameters: supportedParameters } }),
    )
    return this
  }

  lack(model: string): this {
    this.#upstream.stub(modelCheckUrl(model), openRouterError(404, `Model not found: ${model}`))
    return this
  }

  answers(respond: Respond): this {
    this.#gistAnswer = respond
    return this
  }

  sorts(respond: Respond): this {
    this.#sortingAnswer = respond
    return this
  }

  get asked(): readonly AskedCompletion[] {
    return this.#askedFor('gist')
  }

  get sortings(): readonly AskedCompletion[] {
    return this.#askedFor('sorting')
  }

  #askedFor(kind: 'gist' | 'sorting'): readonly AskedCompletion[] {
    return this.#upstream
      .requestsTo(COMPLETIONS_URL)
      .map(({ body }) => askedIn(body))
      .filter((asked) => kindOf(asked) === kind)
  }
}

function kindOf(asked: AskedCompletion): 'gist' | 'sorting' {
  return asked.response_format.json_schema.name
}

function askedIn(body: string | undefined): AskedCompletion {
  return askedSchema.parse(JSON.parse(body ?? ''))
}
