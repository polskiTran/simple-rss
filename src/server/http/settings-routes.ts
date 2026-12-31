import { Hono } from 'hono'
import {
  DEFAULT_MODEL,
  saveModelAccessRequestSchema,
  updateStoriesPrioritiesRequestSchema,
  updateTimezoneRequestSchema,
  type InstallationPreferences,
  type ModelAccess,
  type StoriesPreferences,
} from '../../shared/api.js'
import type { Clock } from '../clock.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import type { ModelAccessService, SaveRefusal } from '../stories/model-access.js'
import { apiError, readJsonBody } from './requests.js'

export interface SettingsRouteDependencies {
  readonly settings: InstallationSettingsStore
  readonly modelAccess: ModelAccessService
  readonly clock: Clock
  readonly nudgeStories: () => void
}

const SAVE_REFUSALS = {
  invalid_model_key: { status: 400, message: 'A key holds no spaces, line breaks or non-ASCII characters' },
  invalid_model_id: { status: 400, message: `A model ID is a publisher and a model, such as ${DEFAULT_MODEL}` },
  model_key_required: { status: 400, message: 'No OpenRouter key is stored, so one is needed' },
  model_key_refused: { status: 422, message: 'OpenRouter refused the key' },
  model_not_found: { status: 422, message: 'OpenRouter has no model with that ID' },
  model_unsuitable: { status: 422, message: 'The model cannot return structured answers' },
  openrouter_no_answer: { status: 502, message: 'OpenRouter did not answer' },
} as const satisfies Readonly<Record<SaveRefusal, { readonly status: number; readonly message: string }>>

export function settingsRoutes(deps: SettingsRouteDependencies): Hono {
  const app = new Hono()

  app.get('/settings', (c) => c.json<InstallationPreferences>({ timezone: deps.settings.effectiveTimezone() }))

  app.put('/settings/timezone', async (c) => {
    const body = await readJsonBody(c, updateTimezoneRequestSchema)
    if (!body.ok) return body.response

    if (!deps.settings.setTimezone(body.value.timezone, deps.clock.now())) {
      return apiError(c, 400, 'unknown_timezone', 'That is not a recognizable IANA timezone')
    }
    return c.json<InstallationPreferences>({ timezone: body.value.timezone })
  })

  app.get('/settings/model-access', (c) => c.json<ModelAccess>(deps.modelAccess.shown()))

  app.put('/settings/model-access', async (c) => {
    const body = await readJsonBody(c, saveModelAccessRequestSchema)
    if (!body.ok) return body.response

    const outcome = await deps.modelAccess.save(body.value)
    if (!outcome.ok) {
      const { status, message } = SAVE_REFUSALS[outcome.reason]
      return apiError(c, status, outcome.reason, message)
    }
    deps.nudgeStories()
    return c.json<ModelAccess>(outcome.access)
  })

  app.delete('/settings/model-access', (c) => {
    deps.modelAccess.remove()
    return c.json<ModelAccess>(deps.modelAccess.shown())
  })

  app.get('/settings/stories-priorities', (c) =>
    c.json<StoriesPreferences>({ priorities: deps.settings.storiesPriorities() }),
  )

  app.put('/settings/stories-priorities', async (c) => {
    const body = await readJsonBody(c, updateStoriesPrioritiesRequestSchema)
    if (!body.ok) return body.response

    const priorities = deps.settings.setStoriesPriorities(body.value.priorities, deps.clock.now())
    return c.json<StoriesPreferences>({ priorities })
  })

  return app
}
