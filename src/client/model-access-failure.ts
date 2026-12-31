import { DEFAULT_MODEL, type ApiErrorCode } from '../shared/api.js'
import { hasOwn } from '../shared/record.js'
import { ApiError } from './api.js'
import type { Feedback } from './password-failure.js'

export type ModelAccessField = 'key' | 'model'

type Explained = NonNullable<Feedback<ModelAccessField>>

const EXPLANATIONS = {
  invalid_model_key: {
    field: 'key',
    reason: 'A key has no spaces, line breaks or accented letters. Copy it again.',
  },
  model_key_required: { field: 'key', reason: 'Enter an OpenRouter key.' },
  model_key_refused: {
    field: 'key',
    reason: 'OpenRouter refused the key. Copy it again, or make a new one there.',
  },
  invalid_model_id: {
    field: 'model',
    reason: `Write the publisher and the model, such as ${DEFAULT_MODEL}.`,
  },
  model_not_found: {
    field: 'model',
    reason: 'OpenRouter has no model with this ID. Copy the ID from its page there.',
  },
  model_unsuitable: {
    field: 'model',
    reason: 'This model can’t return the structured answers Stories need. Choose another.',
  },
  openrouter_no_answer: { note: 'OpenRouter didn’t answer, so nothing was saved. Try again in a moment.' },
} satisfies Partial<Record<ApiErrorCode, Explained>>

export function modelAccessFailure(cause: unknown): Explained {
  if (!(cause instanceof ApiError)) return { note: 'Can’t reach simple. Check your connection and try again.' }
  return hasOwn(EXPLANATIONS, cause.code) ? EXPLANATIONS[cause.code] : { note: 'That didn’t work. Try again.' }
}
