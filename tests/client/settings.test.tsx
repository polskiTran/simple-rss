import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApiErrorCode, ModelAccess } from '../../src/shared/api.js'
import { App } from '../../src/client/app.js'
import { stubApi } from './stub-api.js'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  delete document.documentElement.dataset.appearance
})

function openSettings() {
  window.history.replaceState(null, '', '/settings')
  render(<App />)
}

describe('the Settings timezone', () => {
  it('shows the installation timezone the server holds', async () => {
    stubApi().on('GET /api/settings', { body: { timezone: 'Pacific/Auckland' } })
    openSettings()

    expect(await screen.findByLabelText('Timezone')).toHaveProperty('value', 'Pacific/Auckland')
  })

  it('offers Retry when it does not load, and shows it once it does', async () => {
    let reads = 0
    stubApi().on('GET /api/settings', () => {
      reads += 1
      return reads === 1
        ? { status: 503, body: { error: { code: 'unavailable', message: 'Unavailable' } } }
        : { body: { timezone: 'Pacific/Auckland' } }
    })
    openSettings()

    expect(await screen.findByText('The timezone didn’t load.')).toBeDefined()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByLabelText('Timezone')).toHaveProperty('value', 'Pacific/Auckland')
  })

  it('lets the User change it, sending the choice to the installation', async () => {
    const api = stubApi().on('PUT /api/settings/timezone', (request) => ({
      body: { timezone: (request.body as { timezone: string }).timezone },
    }))
    openSettings()
    const user = userEvent.setup()

    const select = await screen.findByLabelText('Timezone')
    await user.selectOptions(select, 'Pacific/Auckland')

    await waitFor(() => expect(select).toHaveProperty('value', 'Pacific/Auckland'))
    expect(api.requestsTo('PUT /api/settings/timezone')[0]?.body).toEqual({ timezone: 'Pacific/Auckland' })
  })

  it('keeps the select focusable while a choice saves, ignoring another until it lands', async () => {
    const reply = Promise.withResolvers<void>()
    const api = stubApi().on('PUT /api/settings/timezone', async (request) => {
      await reply.promise
      return { body: { timezone: (request.body as { timezone: string }).timezone } }
    })
    openSettings()
    const user = userEvent.setup()

    const select = await screen.findByLabelText('Timezone')
    await user.selectOptions(select, 'Pacific/Auckland')

    await waitFor(() => expect(select.getAttribute('aria-busy')).toBe('true'))
    expect(select).toHaveProperty('disabled', false)
    await user.selectOptions(select, 'Europe/Paris')
    expect(select).toHaveProperty('value', 'Pacific/Auckland')

    reply.resolve()
    await waitFor(() => expect(select.getAttribute('aria-busy')).toBe('false'))
    expect(api.requestsTo('PUT /api/settings/timezone')).toHaveLength(1)
  })

  it('keeps the held timezone and says so when the server refuses the choice', async () => {
    stubApi().on('PUT /api/settings/timezone', {
      status: 400,
      body: { error: { code: 'unknown_timezone', message: 'That is not a recognizable IANA timezone' } },
    })
    openSettings()
    const user = userEvent.setup()

    const select = await screen.findByLabelText('Timezone')
    await user.selectOptions(select, 'Pacific/Auckland')

    expect(await screen.findByText('That timezone isn’t recognized. Choose another.')).toBeDefined()
    expect(select).toHaveProperty('value', 'UTC')
  })
})

const MODEL_ACCESS = '/api/settings/model-access'
const HELD: ModelAccess = { kind: 'configured', keyEnding: '4f2a', model: 'google/gemini-helium' }
const KEY = 'sk-or-v1-secret-9c1d'

const PRIVACY =
  'Once a key is set, the title, opening text and Feed of each new Feed Item go to OpenRouter and the model you name. Set a credit limit on the key at OpenRouter.'

describe('the Settings Stories key and model', () => {
  async function openForm(access: ModelAccess = { kind: 'unconfigured' }) {
    const api = stubApi().on(`GET ${MODEL_ACCESS}`, { body: access })
    openSettings()
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: access.kind === 'configured' ? 'Replace' : 'Add a key' }),
    )
    const form = within(screen.getByRole('form', { name: 'OpenRouter key and model' }))
    return {
      api,
      user,
      form,
      key: form.getByLabelText('Key'),
      model: form.getByLabelText('Model'),
      submit: () => user.click(form.getByRole('button', { name: 'Check and save' })),
    }
  }

  it('says what is missing, and opens a form with the model filled in and what will be sent', async () => {
    const { form, key, model } = await openForm()

    expect(screen.getByText('Needs an OpenRouter key and a model.')).toBeDefined()
    expect(form.getByText(PRIVACY)).toBeDefined()
    expect(key).toHaveProperty('value', '')
    expect(document.activeElement).toBe(key)
    expect(model).toHaveProperty('value', 'google/gemini-helium')
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })

  it('offers Retry when it does not load, and shows it once it does', async () => {
    let reads = 0
    stubApi().on(`GET ${MODEL_ACCESS}`, () => {
      reads += 1
      return reads === 1
        ? { status: 503, body: { error: { code: 'unavailable', message: 'Unavailable' } } }
        : { body: HELD }
    })
    openSettings()

    expect(await screen.findByText('The OpenRouter key and model didn’t load.')).toBeDefined()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Key ending 4f2a, google/gemini-helium')).toBeDefined()
  })

  it('holds the row while it loads', async () => {
    const reply = Promise.withResolvers<void>()
    stubApi().on(`GET ${MODEL_ACCESS}`, async () => {
      await reply.promise
      return { body: HELD }
    })
    openSettings()

    expect(await screen.findByText('Loading the OpenRouter key and model')).toBeDefined()
    reply.resolve()
    expect(await screen.findByRole('button', { name: 'Replace' })).toBeDefined()
  })

  it('gives browsers and password managers no password field to fill or save', async () => {
    const { key } = await openForm()

    expect(key.getAttribute('type')).toBe('text')
    expect(key.getAttribute('autocomplete')).toBe('off')
    for (const optOut of ['data-1p-ignore', 'data-bwignore', 'data-lpignore']) {
      expect(key.getAttribute(optOut), optOut).toBe('true')
    }
    expect(key.closest('form')?.querySelector('input[type="password"]')).toBeNull()
  })

  it('masks the key until Show is pressed', async () => {
    const { user, form, key } = await openForm()
    expect(key.className).toContain('x-masked')

    await user.click(form.getByRole('button', { name: 'Show key' }))

    expect(key.className).not.toContain('x-masked')
  })

  it('saves both, then shows the key’s ending and no trace of the key', async () => {
    const { api, user, key, submit } = await openForm()
    const reply = Promise.withResolvers<void>()
    api.on(`PUT ${MODEL_ACCESS}`, async () => {
      await reply.promise
      return { body: { ...HELD, keyEnding: '9c1d' } }
    })

    await user.type(key, KEY)
    await submit()
    expect(screen.getByRole('button', { name: 'Checking' }).getAttribute('aria-busy')).toBe('true')
    reply.resolve()

    expect(await screen.findByText('Key ending 9c1d, google/gemini-helium')).toBeDefined()
    expect(api.requestsTo(`PUT ${MODEL_ACCESS}`)[0]?.body).toEqual({ key: KEY, model: 'google/gemini-helium' })
    expect(screen.queryByRole('form', { name: 'OpenRouter key and model' })).toBeNull()
    expect(document.documentElement.outerHTML).not.toContain(KEY)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Replace' }))

    await user.click(screen.getByRole('button', { name: 'Replace' }))
    expect(screen.getByLabelText('Key')).toHaveProperty('value', '')
  })

  it('replaces only the model when the key is left empty, and says it keeps the key', async () => {
    const { api, user, form, key, model, submit } = await openForm({ ...HELD, model: 'publisher/current' })
    api.on(`PUT ${MODEL_ACCESS}`, { body: { ...HELD, model: 'publisher/other' } })

    expect(form.getByText('Leave the key empty to keep the one ending 4f2a.')).toBeDefined()
    expect(key.getAttribute('aria-describedby')).toBe(
      form.getByText('Leave the key empty to keep the one ending 4f2a.').id,
    )
    expect(model).toHaveProperty('value', 'publisher/current')
    await user.clear(model)
    await user.type(model, 'publisher/other')
    await submit()

    expect(await screen.findByText('Key ending 4f2a, publisher/other')).toBeDefined()
    expect(api.requestsTo(`PUT ${MODEL_ACCESS}`)[0]?.body).toEqual({ model: 'publisher/other' })
  })

  it('replaces the key when a new one is typed', async () => {
    const { api, user, key, submit } = await openForm(HELD)
    api.on(`PUT ${MODEL_ACCESS}`, { body: { ...HELD, keyEnding: '9c1d' } })

    await user.type(key, KEY)
    await submit()

    expect(await screen.findByText('Key ending 9c1d, google/gemini-helium')).toBeDefined()
    expect(api.requestsTo(`PUT ${MODEL_ACCESS}`)[0]?.body).toEqual({ key: KEY, model: 'google/gemini-helium' })
  })

  it.each([
    ['invalid_model_key', 'Key', 'A key has no spaces, line breaks or accented letters. Copy it again.'],
    ['model_key_required', 'Key', 'Enter an OpenRouter key.'],
    ['model_key_refused', 'Key', 'OpenRouter refused the key. Copy it again, or make a new one there.'],
    ['invalid_model_id', 'Model', 'Write the publisher and the model, such as google/gemini-helium.'],
    ['model_not_found', 'Model', 'OpenRouter has no model with this ID. Copy the ID from its page there.'],
    ['model_unsuitable', 'Model', 'This model can’t return the structured answers Stories need. Choose another.'],
  ] satisfies readonly [ApiErrorCode, string, string][])(
    'explains %s beside its field and keeps what was typed',
    async (code, label, reason) => {
      const { api, user, form, key, submit } = await openForm()
      api.on(`PUT ${MODEL_ACCESS}`, { status: 422, body: { error: { code, message: 'Refused' } } })

      await user.type(key, KEY)
      await submit()

      const field = form.getByLabelText(label)
      await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'))
      expect(field.getAttribute('aria-describedby')).toBe(form.getByText(reason).id)
      expect(document.activeElement).toBe(field)
      expect(key).toHaveProperty('value', KEY)
    },
  )

  it.each([
    [
      'OpenRouter gives no answer',
      { status: 502, body: { error: { code: 'openrouter_no_answer', message: 'No answer' } } },
      'OpenRouter didn’t answer, so nothing was saved. Try again in a moment.',
    ],
    [
      'the installation fails',
      { status: 500, body: { error: { code: 'internal_error', message: 'Internal error' } } },
      'That didn’t work. Try again.',
    ],
  ] as const)('says so in the form when %s, keeping what was typed', async (_, reply, note) => {
    const { api, user, form, key, submit } = await openForm()
    api.on(`PUT ${MODEL_ACCESS}`, reply)

    await user.type(key, KEY)
    await submit()

    expect(await form.findByText(note)).toBeDefined()
    expect(key).toHaveProperty('value', KEY)
  })

  it('removes the key and model only on the confirming press', async () => {
    const api = stubApi()
      .on(`GET ${MODEL_ACCESS}`, { body: HELD })
      .on(`DELETE ${MODEL_ACCESS}`, { body: { kind: 'unconfigured' } })
    openSettings()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove the key ending 4f2a' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Remove the key ending 4f2a' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove' }))
    expect(api.requestsTo(`DELETE ${MODEL_ACCESS}`)).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await user.click(screen.getByRole('button', { name: 'Remove the key ending 4f2a' }))

    const add = await screen.findByRole('button', { name: 'Add a key' })
    expect(document.activeElement).toBe(add)
    expect(screen.queryByText(/Key ending/)).toBeNull()
    expect(api.requestsTo(`DELETE ${MODEL_ACCESS}`)).toHaveLength(1)
  })

  it('keeps the key and says so when it can’t be removed', async () => {
    stubApi().on(`GET ${MODEL_ACCESS}`, { body: HELD }).on(`DELETE ${MODEL_ACCESS}`, { status: 500 })
    openSettings()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await user.click(screen.getByRole('button', { name: 'Remove the key ending 4f2a' }))

    expect(await screen.findByText('The key couldn’t be removed. Try again in a moment.')).toBeDefined()
    expect(screen.getByText('Key ending 4f2a, google/gemini-helium')).toBeDefined()
  })
})

describe('the Settings export actions', () => {
  it('offers the OPML and complete JSON downloads as plain links', async () => {
    stubApi()
    openSettings()

    const opml = await screen.findByRole('link', { name: 'Subscriptions as OPML' })
    expect(opml.getAttribute('href')).toBe('/api/subscriptions/export')
    expect(opml.getAttribute('download')).toBe('subscriptions.opml')

    const json = screen.getByRole('link', { name: 'Everything as JSON' })
    expect(json.getAttribute('href')).toBe('/api/export')
    expect(json.getAttribute('download')).toBe('simple-rss-export.json')
  })
})

describe('the Settings appearance', () => {
  it('offers system, light, and dark, resting on system', async () => {
    stubApi()
    openSettings()

    expect(await screen.findByRole('button', { name: 'System' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('pins a chosen scheme on this device without asking the server', async () => {
    const api = stubApi()
    openSettings()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Dark' }))

    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.documentElement.dataset.appearance).toBe('dark')
    expect(localStorage.getItem('appearance')).toBe('dark')
    expect(api.requests.filter(({ method }) => method !== 'GET')).toEqual([])
  })

  it('returns to following the device when system is chosen again', async () => {
    stubApi()
    openSettings()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Dark' }))
    await user.click(screen.getByRole('button', { name: 'System' }))

    expect(document.documentElement.dataset.appearance).toBeUndefined()
    expect(localStorage.getItem('appearance')).toBeNull()
  })
})
