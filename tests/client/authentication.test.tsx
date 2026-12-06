import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchServiceMeta } from '../../src/client/api.js'
import { App } from '../../src/client/app.js'
import { useAccess } from '../../src/client/authentication.js'
import { StubbedApi, stubApi } from './stub-api.js'

function renderApp(path = '/digest') {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

async function fill(label: string, value: string) {
  await userEvent.type(screen.getByLabelText(label), value)
}

async function press(name: string) {
  await userEvent.click(screen.getByRole('button', { name }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('an installation nobody has claimed', () => {
  it('keeps setup when a read refused during the access check lands after the check answers', async () => {
    stubApi({ claimed: false, authenticated: false }).on('GET /api/meta', {
      status: 401,
      body: { error: { code: 'unauthenticated', message: 'Authentication required' } },
    })
    const { result } = renderHook(useAccess)
    await waitFor(() => expect(result.current.access.kind).toBe('unclaimed'))

    await act(() => fetchServiceMeta().catch(() => undefined))

    expect(result.current.access.kind).toBe('unclaimed')
  })

  it('offers setup rather than a password nobody has chosen', async () => {
    stubApi({ claimed: false, authenticated: false })

    renderApp()

    expect(await screen.findByLabelText('Setup secret')).toBeDefined()
    expect(screen.queryByRole('navigation', { name: 'Places' })).toBeNull()
  })

  it('names the screen, so it is not an unlabelled group of password boxes', async () => {
    stubApi({ claimed: false, authenticated: false })

    renderApp()

    expect(await screen.findByRole('form', { name: 'Claim this installation' })).toBeDefined()
  })

  it('sends the secret and the chosen password, and opens the reader', async () => {
    const api = stubApi({ claimed: false, authenticated: false }).on('POST /api/auth/setup', {
      status: 201,
      body: { claimed: true, authenticated: true },
    })
    renderApp()
    await screen.findByLabelText('Setup secret')

    await fill('Setup secret', 'a-deployment-setup-secret')
    await fill('Password', 'a-calm-reading-password')
    await fill('Confirm password', 'a-calm-reading-password')
    await press('Claim installation')

    expect(api.requestsTo('POST /api/auth/setup')[0]?.body).toEqual({
      setupSecret: 'a-deployment-setup-secret',
      password: 'a-calm-reading-password',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    expect(await screen.findByRole('navigation', { name: 'Places' })).toBeDefined()
  })

  it('refuses to send two passwords that do not match', async () => {
    const api = stubApi({ claimed: false, authenticated: false })
    renderApp()
    await screen.findByLabelText('Setup secret')

    await fill('Setup secret', 'a-deployment-setup-secret')
    await fill('Password', 'a-calm-reading-password')
    await fill('Confirm password', 'a-clam-reading-password')
    await press('Claim installation')

    expect(await screen.findByText(/aren’t the same/)).toBeDefined()
    expect(api.requestsTo('POST /api/auth/setup')).toHaveLength(0)
    const confirm = screen.getByLabelText('Confirm password')
    expect(confirm.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(confirm)
  })

  it('says a password is too short before spending a request on it', async () => {
    const api = stubApi({ claimed: false, authenticated: false })
    renderApp()
    await screen.findByLabelText('Setup secret')

    await fill('Setup secret', 'a-deployment-setup-secret')
    await fill('Password', 'short')
    await fill('Confirm password', 'short')
    await press('Claim installation')

    expect(await screen.findByText(/at least 12 characters/i)).toBeDefined()
    expect(api.requestsTo('POST /api/auth/setup')).toHaveLength(0)
  })

  it('rejects a pasted password beyond the UTF-8 hashing limit before sending it', async () => {
    const api = stubApi({ claimed: false, authenticated: false })
    renderApp()
    await screen.findByLabelText('Setup secret')
    const password = '界'.repeat(400)

    await fill('Setup secret', 'a-deployment-setup-secret')
    await userEvent.click(screen.getByLabelText('Password'))
    await userEvent.paste(password)
    await userEvent.click(screen.getByLabelText('Confirm password'))
    await userEvent.paste(password)
    await press('Claim installation')

    expect(await screen.findByText(/password is too long/i)).toBeDefined()
    expect(api.requestsTo('POST /api/auth/setup')).toHaveLength(0)
  })

  it('says plainly that the setup secret was wrong', async () => {
    stubApi({ claimed: false, authenticated: false }).on('POST /api/auth/setup', {
      status: 401,
      body: { error: { code: 'invalid_credentials', message: 'Invalid credentials' } },
    })
    renderApp()
    await screen.findByLabelText('Setup secret')

    await fill('Setup secret', 'not-the-setup-secret')
    await fill('Password', 'a-calm-reading-password')
    await fill('Confirm password', 'a-calm-reading-password')
    await press('Claim installation')

    expect(await screen.findByText(/setup secret isn’t right/i)).toBeDefined()
    expect(document.activeElement).toBe(screen.getByLabelText('Setup secret'))
  })

  it('names what the deployment must set when its setup secret is missing or too short', async () => {
    stubApi({ claimed: false, authenticated: false }).on('POST /api/auth/setup', {
      status: 503,
      body: { error: { code: 'setup_unavailable', message: 'setup secret is too short' } },
    })
    renderApp()
    await screen.findByLabelText('Setup secret')

    await fill('Setup secret', 'short-secret')
    await fill('Password', 'a-calm-reading-password')
    await fill('Confirm password', 'a-calm-reading-password')
    await press('Claim installation')

    expect(await screen.findByText(/SETUP_SECRET set to at least 16 characters/)).toBeDefined()
  })

  it('moves to the sign-in screen when someone else claimed it first', async () => {
    const api = new StubbedApi({ claimed: false, authenticated: false }).on('POST /api/auth/setup', {
      status: 409,
      body: { error: { code: 'already_claimed', message: 'This installation already has a User' } },
    })
    api.install()
    renderApp()
    await screen.findByLabelText('Setup secret')
    api.authStatus({ claimed: true, authenticated: false })

    await fill('Setup secret', 'a-deployment-setup-secret')
    await fill('Password', 'a-calm-reading-password')
    await fill('Confirm password', 'a-calm-reading-password')
    await press('Claim installation')

    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeDefined())
    expect(screen.queryByLabelText('Setup secret')).toBeNull()
  })
})

describe('coming back to a claimed installation', () => {
  it('asks only for the password, and offers no way to register', async () => {
    stubApi({ claimed: true, authenticated: false })

    renderApp()

    expect(await screen.findByLabelText('Password')).toBeDefined()
    expect(screen.queryByLabelText('Setup secret')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Places' })).toBeNull()
  })

  it('leaves the mark as a mark, not a way into a reader that would refuse', async () => {
    stubApi({ claimed: true, authenticated: false })

    renderApp()

    await screen.findByLabelText('Password')
    expect(screen.getByText('simple')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'simple' })).toBeNull()
  })

  it('says on the field, without a request, when Sign in is pressed with no password', async () => {
    const api = stubApi({ claimed: true, authenticated: false })
    renderApp()
    const field = await screen.findByLabelText('Password')

    await press('Sign in')

    expect(api.requestsTo('POST /api/auth/session')).toHaveLength(0)
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(await screen.findByText('Enter your password.')).toBeDefined()
    expect(document.activeElement).toBe(field)
  })

  it('opens the reader once the password is accepted', async () => {
    stubApi({ claimed: true, authenticated: false }).on('POST /api/auth/session', {
      body: { claimed: true, authenticated: true },
    })
    renderApp()
    await screen.findByLabelText('Password')

    await fill('Password', 'a-calm-reading-password')
    await press('Sign in')

    expect(await screen.findByRole('navigation', { name: 'Places' })).toBeDefined()
  })

  it('says only that the password was wrong', async () => {
    stubApi({ claimed: true, authenticated: false }).on('POST /api/auth/session', {
      status: 401,
      body: { error: { code: 'invalid_credentials', message: 'Invalid credentials' } },
    })
    renderApp()
    await screen.findByLabelText('Password')

    await fill('Password', 'the-wrong-password')
    await press('Sign in')

    const notice = await screen.findByText(/That password isn’t right/)
    expect(notice.textContent).not.toMatch(/user|claimed|attempt/i)
  })

  it('clears the field after a refusal, so the next attempt starts clean', async () => {
    stubApi({ claimed: true, authenticated: false }).on('POST /api/auth/session', {
      status: 401,
      body: { error: { code: 'invalid_credentials', message: 'Invalid credentials' } },
    })
    renderApp()
    await screen.findByLabelText('Password')

    await fill('Password', 'the-wrong-password')
    await press('Sign in')

    await screen.findByText(/isn’t right/)
    const field = screen.getByLabelText('Password')
    expect(field).toHaveProperty('value', '')
    expect(document.activeElement).toBe(field)
  })

  it('passes on how long to wait when the installation is refusing attempts', async () => {
    stubApi({ claimed: true, authenticated: false }).on('POST /api/auth/session', {
      status: 429,
      headers: { 'retry-after': '600' },
      body: { error: { code: 'too_many_attempts', message: 'Too many attempts' } },
    })
    renderApp()
    await screen.findByLabelText('Password')

    await fill('Password', 'a-calm-reading-password')
    await press('Sign in')

    expect(await screen.findByText(/Too many attempts\. Try again in 10 minutes\./)).toBeDefined()
  })

  it('shows one reason at a time, so a field’s reason replaces the note before it', async () => {
    stubApi({ claimed: true, authenticated: false }).on('POST /api/auth/session', {
      status: 429,
      headers: { 'retry-after': '600' },
      body: { error: { code: 'too_many_attempts', message: 'Too many attempts' } },
    })
    renderApp()
    await screen.findByLabelText('Password')

    await fill('Password', 'a-calm-reading-password')
    await press('Sign in')
    await screen.findByText(/Too many attempts/)
    await press('Sign in')

    expect(await screen.findByText('Enter your password.')).toBeDefined()
    expect(screen.queryByText(/Too many attempts/)).toBeNull()
  })

  it('says it cannot reach simple, and gets through on Retry once the server answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network error')
      }),
    )
    renderApp()

    expect(await screen.findByRole('heading', { name: 'Can’t reach simple' })).toBeDefined()
    stubApi({ claimed: true, authenticated: false })
    await press('Retry')

    expect(await screen.findByLabelText('Password')).toBeDefined()
  })

  it('blames the server, not the connection, when the status fails its schema', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ unexpected: true })),
    )
    renderApp()

    expect(await screen.findByRole('heading', { name: 'simple isn’t available' })).toBeDefined()
  })

  it('asks again on its own when the connection comes back after the offline screen is listening', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network error')
      }),
    )
    renderApp()
    await screen.findByRole('heading', { name: 'Can’t reach simple' })

    stubApi({ claimed: true, authenticated: false })
    await waitFor(() => {
      window.dispatchEvent(new Event('online'))
      expect(screen.getByLabelText('Password')).toBeDefined()
    })
  })
})

describe('leaving the reader', () => {
  it('signs out and returns to the sign-in screen', async () => {
    const api = stubApi().on('DELETE /api/auth/session', { status: 204 })
    renderApp('/settings')
    await screen.findByRole('navigation', { name: 'Places' })

    await press('Sign out')

    expect(api.requestsTo('DELETE /api/auth/session')).toHaveLength(1)
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeDefined()
  })

  it('stays signed in and says so through a status line that was already listening', async () => {
    stubApi().on('DELETE /api/auth/session', {
      status: 503,
      body: { error: { code: 'unavailable', message: 'Unavailable' } },
    })
    renderApp('/settings')
    await screen.findByRole('navigation', { name: 'Places' })
    const listening = screen.getAllByRole('status')

    await press('Sign out')

    expect(listening).toContain(await screen.findByText('Couldn’t sign out. Try again in a moment.'))
    expect(screen.getByRole('navigation', { name: 'Places' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
  })

  it('changes the password and says every device must sign in again', async () => {
    const api = stubApi().on('POST /api/auth/password', { body: { claimed: true, authenticated: false } })
    renderApp('/settings')
    await screen.findByRole('navigation', { name: 'Places' })

    await press('Change password')
    await fill('Current password', 'a-calm-reading-password')
    await fill('New password', 'a-replacement-password')
    await fill('Confirm new password', 'a-replacement-password')
    await userEvent.click(
      within(screen.getByRole('form', { name: 'Change password' })).getByRole('button', { name: 'Change password' }),
    )

    expect(api.requestsTo('POST /api/auth/password')[0]?.body).toEqual({
      currentPassword: 'a-calm-reading-password',
      newPassword: 'a-replacement-password',
    })
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeDefined()
  })

  it('keeps Change password pressable and refuses an empty change on the Current password line', async () => {
    const api = stubApi()
    renderApp('/settings')
    await screen.findByRole('navigation', { name: 'Places' })

    await press('Change password')
    const submit = within(screen.getByRole('form', { name: 'Change password' })).getByRole('button', {
      name: 'Change password',
    })
    expect(submit.hasAttribute('disabled')).toBe(false)
    await userEvent.click(submit)

    const current = screen.getByLabelText('Current password')
    expect(document.activeElement).toBe(current)
    expect(current.getAttribute('aria-invalid')).toBe('true')
    expect(current.getAttribute('aria-describedby')).toBe(screen.getByText('Enter your current password.').id)
    expect(api.requestsTo('POST /api/auth/password')).toHaveLength(0)
  })

  it('warns before the change that it signs out every device', async () => {
    stubApi()
    renderApp('/settings')
    await screen.findByRole('navigation', { name: 'Places' })

    await press('Change password')

    expect(screen.getByText(/signs out every device/i)).toBeDefined()
  })

  it('keeps the User where they are when the current password is wrong', async () => {
    stubApi().on('POST /api/auth/password', {
      status: 401,
      body: { error: { code: 'invalid_credentials', message: 'Invalid credentials' } },
    })
    renderApp('/settings')
    await screen.findByRole('navigation', { name: 'Places' })

    await press('Change password')
    await fill('Current password', 'not-the-current-one')
    await fill('New password', 'a-replacement-password')
    await fill('Confirm new password', 'a-replacement-password')
    await userEvent.click(
      within(screen.getByRole('form', { name: 'Change password' })).getByRole('button', { name: 'Change password' }),
    )

    expect(await screen.findByText(/That password isn’t right/)).toBeDefined()
    expect(screen.getByRole('form', { name: 'Change password' })).toBeDefined()
    expect(window.location.pathname).toBe('/settings')
  })

  it('returns to the sign-in screen when a session ends between requests', async () => {
    stubApi().on('GET /api/meta', {
      status: 401,
      body: { error: { code: 'unauthenticated', message: 'Authentication required' } },
    })

    renderApp('/settings')

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeDefined()
  })
})
