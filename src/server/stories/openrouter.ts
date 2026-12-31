import { z } from 'zod'
import type { AccountFailure } from '../../shared/api.js'
import type { JsonValue } from '../../shared/json.js'
import { REASONING_EFFORTS, type ReasoningEffort } from '../persistence/schema.js'
import { neverReachedPublisher, type Retrieval, type RetrievalFailureCode } from '../upstream/retrieval.js'

const API = 'https://openrouter.ai/api/v1'

const errorAnswerSchema = z.object({
  error: z.object({ code: z.number().optional().catch(undefined) }),
})

const keyAnswerSchema = z.object({ data: z.object({}) })

const MAX_COMPLETION_PRICE_FOR_HIGH_EFFORT = 2e-6

const modelSchema = z.object({
  supported_parameters: z.array(z.string()),
  reasoning: z
    .object({
      mandatory: z.boolean().nullish(),
      supported_efforts: z.array(z.string()).nullish(),
    })
    .nullish(),
  pricing: z
    .object({
      completion: z.union([z.string(), z.number()]).nullish(),
    })
    .nullish(),
})

const modelAnswerSchema = z.object({ data: modelSchema })

export interface ReasoningEfforts {
  readonly gist: ReasoningEffort | null
  readonly sorting: ReasoningEffort | null
}

export type CheckFailure = 'model_key_refused' | 'model_not_found' | 'model_unsuitable' | 'openrouter_no_answer'

export type CheckOutcome =
  | { readonly ok: true; readonly efforts: ReasoningEfforts }
  | { readonly ok: false; readonly reason: CheckFailure }

export async function checkKeyAndModel(retrieval: Retrieval, key: string, model: string): Promise<CheckOutcome> {
  const [keyAnswer, modelAnswer] = await Promise.all([
    ask(retrieval, key, `${API}/key`, keyAnswerSchema),
    ask(retrieval, key, `${API}/model/${model}`, modelAnswerSchema),
  ])

  if (!keyAnswer.ok && keyAnswer.status === 401) return { ok: false, reason: 'model_key_refused' }
  if (!modelAnswer.ok && modelAnswer.status === 404) return { ok: false, reason: 'model_not_found' }
  if (!keyAnswer.ok || !modelAnswer.ok) return { ok: false, reason: 'openrouter_no_answer' }

  const described = modelAnswer.value.data
  if (!described.supported_parameters.includes('structured_outputs')) return { ok: false, reason: 'model_unsuitable' }
  return { ok: true, efforts: reasoningEffortsFor(described) }
}

export function reasoningEffortsFor({
  supported_parameters: parameters,
  reasoning,
  pricing,
}: z.infer<typeof modelSchema>): ReasoningEfforts {
  if (!parameters.includes('reasoning') || !reasoning) return { gist: null, sorting: null }

  const available = offeredEfforts(reasoning.supported_efforts).filter(
    (effort) => effort !== 'none' || reasoning.mandatory !== true,
  )
  const lowest = available[0] ?? null
  const highest = available.at(-1) ?? null
  const completionPrice = completionPricePerToken(pricing?.completion)
  const sorting =
    completionPrice !== undefined && completionPrice <= MAX_COMPLETION_PRICE_FOR_HIGH_EFFORT
      ? highest
      : available.includes('low')
        ? 'low'
        : lowest
  return { gist: lowest, sorting }
}

function completionPricePerToken(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

function offeredEfforts(listed: readonly string[] | null | undefined): readonly ReasoningEffort[] {
  if (listed === undefined) return ['none']
  if (listed === null) return REASONING_EFFORTS
  return REASONING_EFFORTS.filter((effort) => listed.includes(effort))
}

type Answer<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly status: number | undefined }

async function ask<T>(
  retrieval: Retrieval,
  key: string,
  url: string,
  schema: z.ZodType<T, unknown>,
): Promise<Answer<T>> {
  const answer = await retrieval.retrieveBytes({ operation: 'model-check', url, key })
  if (!answer.ok) return { ok: false, status: answer.status }

  const body = parsedJson(new TextDecoder().decode(answer.bytes))
  const failure = errorAnswerSchema.safeParse(body)
  if (failure.success) return { ok: false, status: failure.data.error.code }
  const parsed = schema.safeParse(body)
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, status: undefined }
}

const choiceSchema = z.object({
  finish_reason: z.string().nullish().catch(null),
  message: z.object({ content: z.string() }).nullish().catch(null),
  error: z
    .object({ code: z.number().optional().catch(undefined) })
    .nullish()
    .catch(null),
})

const completionSchema = z.object({ choices: z.tuple([choiceSchema]).rest(z.unknown()) })

const CUT_SHORT: ReadonlySet<string | null | undefined> = new Set(['length', 'content_filter'])

const ACCOUNT_FAILURE_CODES: ReadonlyMap<number | undefined, AccountFailure> = new Map([
  [401, 'key-refused'],
  [402, 'out-of-credits'],
  [404, 'model-unavailable'],
])

export interface ModelQuestion<T> {
  readonly key: string
  readonly model: string
  readonly effort: ReasoningEffort | null
  readonly system: string
  readonly user: string
  readonly maxTokens: number
  readonly serviceTier?: 'flex'
  readonly deadlineMs?: number
  readonly answerName: string
  readonly answerJsonSchema: JsonValue
  readonly answerSchema: z.ZodType<T, unknown>
  readonly signal: AbortSignal
}

export interface Unanswered {
  readonly kind: 'no-answer'
  readonly cause: RetrievalFailureCode | 'error_answer' | 'unreadable_answer'
  readonly status: number | undefined
}

export type ModelAnswer<T> =
  | { readonly kind: 'answered'; readonly value: T }
  | { readonly kind: 'unusable' }
  | Unanswered
  | { readonly kind: 'account-failure'; readonly failure: AccountFailure }
  | { readonly kind: 'withdrawn' }

export async function askModel<T>(retrieval: Retrieval, question: ModelQuestion<T>): Promise<ModelAnswer<T>> {
  const deadline = new AbortController()
  const timer = question.deadlineMs === undefined ? undefined : setTimeout(() => deadline.abort(), question.deadlineMs)
  const answer = await retrieval.retrieveBytes({
    operation: 'model',
    url: `${API}/chat/completions`,
    key: question.key,
    signal: AbortSignal.any([question.signal, deadline.signal]),
    body: {
      model: question.model,
      messages: [
        { role: 'system', content: question.system },
        { role: 'user', content: question.user },
      ],
      ...(question.effort === null ? {} : { reasoning: { effort: question.effort } }),
      response_format: {
        type: 'json_schema',
        json_schema: { name: question.answerName, strict: true, schema: question.answerJsonSchema },
      },
      max_tokens: question.maxTokens,
      ...(question.serviceTier === undefined ? {} : { service_tier: question.serviceTier }),
      provider: { require_parameters: true, data_collection: 'deny' },
    },
  })
  clearTimeout(timer)
  if (!answer.ok && deadline.signal.aborted && !question.signal.aborted) return unanswered('timeout', undefined)
  if (!answer.ok) return neverReachedPublisher(answer) ? { kind: 'withdrawn' } : unanswered(answer.code, answer.status)

  const body = parsedJson(new TextDecoder().decode(answer.bytes))
  const failure = errorAnswerSchema.safeParse(body)
  if (failure.success) return unanswered('error_answer', failure.data.error.code)
  const completion = completionSchema.safeParse(body)
  if (!completion.success) return unanswered('unreadable_answer', undefined)

  const [choice] = completion.data.choices
  if (choice.finish_reason === 'error' || choice.error) return unanswered('error_answer', choice.error?.code)
  if (CUT_SHORT.has(choice.finish_reason) || !choice.message) return { kind: 'unusable' }
  const value = question.answerSchema.safeParse(parsedJson(choice.message.content))
  return value.success ? { kind: 'answered', value: value.data } : { kind: 'unusable' }
}

function unanswered(cause: Unanswered['cause'], status: number | undefined): ModelAnswer<never> {
  const failure = ACCOUNT_FAILURE_CODES.get(status)
  return failure === undefined ? { kind: 'no-answer', cause, status } : { kind: 'account-failure', failure }
}

const chargeSchema = z.object({
  usage: z.object({
    cost: z.number().nullish().catch(null),
    cost_details: z
      .object({ upstream_inference_cost: z.number().nullish().catch(null) })
      .nullish()
      .catch(null),
  }),
})

export function chargedFor(answer: Uint8Array): number {
  const charge = chargeSchema.safeParse(parsedJson(new TextDecoder().decode(answer)))
  if (!charge.success) return 0
  const { cost, cost_details: details } = charge.data.usage
  return (cost ?? 0) + (details?.upstream_inference_cost ?? 0)
}

function parsedJson(text: string): JsonValue | undefined {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
