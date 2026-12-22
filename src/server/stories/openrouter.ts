import { z } from 'zod'
import { REASONING_EFFORTS, type ReasoningEffort } from '../persistence/schema.js'
import type { Retrieval } from '../upstream/retrieval.js'

const API = 'https://openrouter.ai/api/v1'

const errorAnswerSchema = z.object({
  error: z.object({ code: z.number().optional().catch(undefined) }),
})

const keyAnswerSchema = z.object({ data: z.object({}) })

const modelSchema = z.object({
  supported_parameters: z.array(z.string()),
  reasoning: z
    .object({
      mandatory: z.boolean().nullish(),
      supported_efforts: z.array(z.string()).nullish(),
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
}: z.infer<typeof modelSchema>): ReasoningEfforts {
  if (!parameters.includes('reasoning') || !reasoning) return { gist: null, sorting: null }

  const available = offeredEfforts(reasoning.supported_efforts).filter(
    (effort) => effort !== 'none' || reasoning.mandatory !== true,
  )
  const lowest = available[0] ?? null
  return { gist: lowest, sorting: available.includes('low') ? 'low' : lowest }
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
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<Answer<T>> {
  const answer = await retrieval.retrieveBytes({ operation: 'model-check', url, key })
  if (!answer.ok) return { ok: false, status: answer.status }

  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(answer.bytes))
  } catch {
    return { ok: false, status: undefined }
  }

  const failure = errorAnswerSchema.safeParse(body)
  if (failure.success) return { ok: false, status: failure.data.error.code }
  const parsed = schema.safeParse(body)
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, status: undefined }
}
