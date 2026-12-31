import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MODEL, type ApiErrorCode, type ModelAccess } from '../../src/shared/api.js'
import { App } from '../../src/client/app.js'
import { openCell } from './cell.js'
import { stubApi } from './stub-api.js'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  delete document.documentElement.dataset.appearance
  delete document.documentElement.dataset.uiText
  delete document.documentElement.dataset.readingText
})

function openSettings(path = '/settings') {
  window.history.replaceState(null, '', path)
  render(<App />)
}

describe('the Settings colophon', () => {
  it('opens from the action star with the author and source link', async () => {
    stubApi()
    openSettings()
    const user = userEvent.setup()

    const cell = await openCell(user, 'Settings')
    expect(within(cell).getByText('Made with intention by')).toBeDefined()
    expect(within(cell).getByText('Tiep')).toBeDefined()
    const source = within(cell).getByRole('link', { name: 'Source on GitHub' })
    expect(source.getAttribute('href')).toBe('https://github.com/polskiTran/simple-rss')
  })
})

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
const HELD: ModelAccess = { kind: 'configured', keyEnding: '4f2a', model: DEFAULT_MODEL }
const KEY = 'sk-or-v1-secret-9c1d'

const PRIVACY =
  'Once a key is set, the title, opening text and Feed of each new Feed Item go to OpenRouter and the model you name. Set a credit limit on the key at OpenRouter.'

const KEEPS_HELD_KEY = 'Leave the key empty to keep the one ending 4f2a.'

describe('the Settings Stories key and model', () => {
  async function openForm(access: ModelAccess = { kind: 'unconfigured' }) {
    const api = stubApi().on(`GET ${MODEL_ACCESS}`, { body: access })
    openSettings('/settings/stories')
    const user = userEvent.setup()
    const form = within(await screen.findByRole('form', { name: 'OpenRouter key and model' }))
    return {
      api,
      user,
      form,
      key: form.getByLabelText('Key'),
      model: form.getByLabelText('Model'),
      submit: () => user.click(form.getByRole('button', { name: 'Check and save' })),
    }
  }

  it('shows an empty key, the model filled in and what will be sent, with nothing to press first', async () => {
    const { form, key, model } = await openForm()

    expect(form.getByText(PRIVACY)).toBeDefined()
    expect(key).toHaveProperty('value', '')
    expect(key.getAttribute('placeholder')).toBeNull()
    expect(key.getAttribute('aria-describedby')).toBe(form.getByText('Stories need a key from OpenRouter.').id)
    expect(model).toHaveProperty('value', DEFAULT_MODEL)
    expect(screen.queryByRole('button', { name: 'Remove key' })).toBeNull()
  })

  it('offers Retry when it does not load, and shows it once it does', async () => {
    let reads = 0
    stubApi().on(`GET ${MODEL_ACCESS}`, () => {
      reads += 1
      return reads === 1
        ? { status: 503, body: { error: { code: 'unavailable', message: 'Unavailable' } } }
        : { body: HELD }
    })
    openSettings('/settings/stories')

    expect(await screen.findByText('The OpenRouter key and model didn’t load.')).toBeDefined()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText(KEEPS_HELD_KEY)).toBeDefined()
  })

  it('holds both fields while they load', async () => {
    const reply = Promise.withResolvers<void>()
    stubApi().on(`GET ${MODEL_ACCESS}`, async () => {
      await reply.promise
      return { body: HELD }
    })
    openSettings('/settings/stories')

    expect(await screen.findByLabelText('Loading the OpenRouter key')).toBeDefined()
    expect(screen.getByLabelText('Loading the model')).toBeDefined()
    reply.resolve()
    expect(await screen.findByRole('button', { name: 'Remove key' })).toBeDefined()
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

  it('saves both in place, then shows the key’s ending and no trace of the key', async () => {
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

    expect(await screen.findByText('Checked and saved.')).toBeDefined()
    expect(api.requestsTo(`PUT ${MODEL_ACCESS}`)[0]?.body).toEqual({ key: KEY, model: DEFAULT_MODEL })
    expect(key).toHaveProperty('value', '')
    expect(key.getAttribute('placeholder')).toContain('9c1d')
    expect(document.documentElement.outerHTML).not.toContain(KEY)
    expect(document.activeElement).toBe(await screen.findByRole('button', { name: 'Check and save' }))

    await user.type(key, 'x')
    expect(screen.queryByText('Checked and saved.')).toBeNull()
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

    expect(await screen.findByText('Checked and saved.')).toBeDefined()
    expect(model).toHaveProperty('value', 'publisher/other')
    expect(api.requestsTo(`PUT ${MODEL_ACCESS}`)[0]?.body).toEqual({ model: 'publisher/other' })
  })

  it('replaces the key when a new one is typed', async () => {
    const { api, user, key, submit } = await openForm(HELD)
    api.on(`PUT ${MODEL_ACCESS}`, { body: { ...HELD, keyEnding: '9c1d' } })

    await user.type(key, KEY)
    await submit()

    expect(await screen.findByText('Leave the key empty to keep the one ending 9c1d.')).toBeDefined()
    expect(api.requestsTo(`PUT ${MODEL_ACCESS}`)[0]?.body).toEqual({ key: KEY, model: DEFAULT_MODEL })
  })

  it.each([
    ['invalid_model_key', 'Key', 'A key has no spaces, line breaks or accented letters. Copy it again.'],
    ['model_key_required', 'Key', 'Enter an OpenRouter key.'],
    ['model_key_refused', 'Key', 'OpenRouter refused the key. Copy it again, or make a new one there.'],
    ['invalid_model_id', 'Model', `Write the publisher and the model, such as ${DEFAULT_MODEL}.`],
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
    openSettings('/settings/stories')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Remove key' }))
    expect(screen.queryByRole('button', { name: 'Check and save' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove the key ending 4f2a' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Remove the key ending 4f2a' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove key' }))
    expect(api.requestsTo(`DELETE ${MODEL_ACCESS}`)).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Remove key' }))
    await user.click(screen.getByRole('button', { name: 'Remove the key ending 4f2a' }))

    expect(await screen.findByText('Key removed.')).toBeDefined()
    expect(document.activeElement).toBe(screen.getByLabelText('Key'))
    expect(screen.queryByRole('button', { name: 'Remove key' })).toBeNull()
    expect(document.documentElement.outerHTML).not.toContain('4f2a')
    expect(api.requestsTo(`DELETE ${MODEL_ACCESS}`)).toHaveLength(1)
  })

  it('keeps the key and says so when it can’t be removed', async () => {
    stubApi().on(`GET ${MODEL_ACCESS}`, { body: HELD }).on(`DELETE ${MODEL_ACCESS}`, { status: 500 })
    openSettings('/settings/stories')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Remove key' }))
    await user.click(screen.getByRole('button', { name: 'Remove the key ending 4f2a' }))

    expect(await screen.findByText('The key couldn’t be removed. Try again in a moment.')).toBeDefined()
    expect(screen.getByText(KEEPS_HELD_KEY)).toBeDefined()
  })
})

const PRIORITIES = '/api/settings/stories-priorities'

describe('the Settings Stories priorities', () => {
  it('loads saved priorities, updates them, and clears when blank', async () => {
    const api = stubApi()
      .on(`GET ${PRIORITIES}`, { body: { priorities: 'Surface long essays from quiet blogs.' } })
      .on(`PUT ${PRIORITIES}`, (request) => ({
        body: { priorities: (request.body as { priorities: string | null }).priorities },
      }))
    openSettings('/settings/stories')
    const user = userEvent.setup()

    const field = await screen.findByLabelText('Priorities')
    expect(field).toHaveProperty('value', 'Surface long essays from quiet blogs.')

    await user.clear(field)
    await user.type(field, 'Focus on systems and security.')
    await user.click(screen.getByRole('button', { name: 'Save priorities' }))

    expect(await screen.findByText('Saved. Applied on the next sort.')).toBeDefined()
    expect(api.requestsTo(`PUT ${PRIORITIES}`)[0]?.body).toEqual({ priorities: 'Focus on systems and security.' })

    await user.clear(field)
    await user.click(screen.getByRole('button', { name: 'Save priorities' }))

    expect(await screen.findByText('Priorities cleared.')).toBeDefined()
    expect(api.requestsTo(`PUT ${PRIORITIES}`)[1]?.body).toEqual({ priorities: null })
  })
})

describe('the Settings pages', () => {
  const pages = () => within(screen.getByRole('navigation', { name: 'Settings' }))

  it('opens on Reading, and marks the page it shows', async () => {
    stubApi()
    openSettings()

    expect(await screen.findByRole('heading', { level: 2, name: 'Reading' })).toBeDefined()
    expect(
      pages()
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Reading', 'Stories', 'Export', 'Account'])
    expect(pages().getByRole('link', { name: 'Reading' }).getAttribute('aria-current')).toBe('page')
  })

  it('shows one page at a time, each at its own address, without stacking history entries', async () => {
    stubApi()
    openSettings()
    const user = userEvent.setup()
    const entries = window.history.length

    await user.click(await screen.findByRole('link', { name: 'Account' }))

    expect(window.location.pathname).toBe('/settings/account')
    expect(document.title).toBe('Account settings — simple')
    expect(window.history.length).toBe(entries)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Account')
    expect(screen.queryByLabelText('Timezone')).toBeNull()
    expect(document.activeElement).toBe(pages().getByRole('link', { name: 'Account' }))

    await user.click(pages().getByRole('link', { name: 'Reading' }))
    expect(window.location.pathname).toBe('/settings')
  })
})

describe('the Settings export actions', () => {
  it('offers the OPML and complete JSON downloads as plain links', async () => {
    stubApi()
    openSettings('/settings/export')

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

describe('the Settings text sizes', () => {
  it('sets Interface text and Reading text independently on this device', async () => {
    const api = stubApi()
    openSettings()
    const user = userEvent.setup()

    const uiGroup = within(await screen.findByRole('group', { name: 'Interface text' }))
    const readingGroup = within(screen.getByRole('group', { name: 'Reading text' }))

    expect(uiGroup.getByRole('button', { name: 'Small' }).getAttribute('aria-pressed')).toBe('true')
    expect(readingGroup.getByRole('button', { name: 'Medium' }).getAttribute('aria-pressed')).toBe('true')

    await user.click(uiGroup.getByRole('button', { name: 'Large' }))
    expect(document.documentElement.dataset.uiText).toBe('large')
    expect(localStorage.getItem('ui-text-size')).toBe('large')

    await user.click(readingGroup.getByRole('button', { name: 'Large' }))
    expect(document.documentElement.dataset.readingText).toBe('large')
    expect(localStorage.getItem('text-size')).toBe('large')

    await user.click(uiGroup.getByRole('button', { name: 'Small' }))
    await user.click(readingGroup.getByRole('button', { name: 'Medium' }))
    expect(document.documentElement.dataset.uiText).toBeUndefined()
    expect(document.documentElement.dataset.readingText).toBeUndefined()
    expect(localStorage.getItem('ui-text-size')).toBeNull()
    expect(localStorage.getItem('text-size')).toBeNull()
    expect(api.requests.filter(({ method }) => method !== 'GET')).toEqual([])
  })
})
