import { DEFAULT_MODEL, type ApiErrorCode } from '../shared/api.js'
import { hasOwn } from '../shared/record.js'
import { ApiError } from './api.js'
import type { Feedback } from './password-failure.js'

export type ModelAccessField = 'key' | 'model'

type Explained = NonNullable<Feedback<ModelAccessField>>

const EXPLANATIONS = {
  invalid_model_key: {
    field: 'key',
    reason: 'Invalid key format.',
  },
  model_key_required: { field: 'key', reason: 'Enter an OpenRouter key.' },
  model_key_refused: {
    field: 'key',
    reason: 'OpenRouter rejected this key.',
  },
  invalid_model_id: {
    field: 'model',
    reason: `Use provider/model format, like ${DEFAULT_MODEL}.`,
  },
  model_not_found: {
    field: 'model',
    reason: 'Model not found on OpenRouter.',
  },
  model_unsuitable: {
    field: 'model',
    reason: 'This model doesn’t support structured output. Choose another.',
  },
  openrouter_no_answer: { note: 'OpenRouter didn’t respond. Try again.' },
} satisfies Partial<Record<ApiErrorCode, Explained>>

export function modelAccessFailure(cause: unknown): Explained {
  if (!(cause instanceof ApiError)) return { note: 'Can’t reach simple. Check your connection and try again.' }
  return hasOwn(EXPLANATIONS, cause.code) ? EXPLANATIONS[cause.code] : { note: 'That didn’t work. Try again.' }
}
