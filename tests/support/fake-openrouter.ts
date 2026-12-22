import type { FixtureResponse, UpstreamFixtures } from './upstream-fixtures.js'

export const KEY_CHECK_URL = 'https://openrouter.ai/api/v1/key'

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

export class FakeOpenRouter {
  readonly #upstream: UpstreamFixtures
  readonly #keys = new Set<string>()

  constructor(upstream: UpstreamFixtures) {
    this.#upstream = upstream
    upstream.stubDynamic(KEY_CHECK_URL, ({ headers }) =>
      this.#keys.has(headers.authorization?.replace(/^Bearer /, '') ?? '')
        ? answered({ data: { label: 'sk-or-v1-abc...123', limit: null, usage: 0 } })
        : openRouterError(401, 'No cookie auth credentials found'),
    )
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
}
