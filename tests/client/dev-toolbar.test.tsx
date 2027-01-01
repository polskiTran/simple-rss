import { act, fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getDevSnapshot, updateConfig } from '../../src/client/dev/dev-state.js'
import { install } from '../../src/client/dev/worst-case.js'

const realFetch = window.fetch

function toolbarRoot(): HTMLElement {
  const host = document.querySelector('[data-simple-rss-dev]')
  const root = host?.shadowRoot?.querySelector('.dt-root')
  if (!(root instanceof HTMLElement)) throw new Error('dev toolbar host not mounted')
  return root
}

describe('the Simple RSS dev toolbar and network controls', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    document.documentElement.removeAttribute('dir')
    document.documentElement.removeAttribute('data-appearance')
  })

  afterEach(() => {
    window.fetch = realFetch
    document.body.replaceChildren()
    document.documentElement.removeAttribute('dir')
    document.documentElement.removeAttribute('data-appearance')
  })

  it('mounts inside an isolated shadow root with the Dev data host label', async () => {
    window.history.replaceState(null, '', '/?data=typical')
    await act(async () => {
      install()
    })
    const host = document.querySelector('[aria-label="Dev data"]')
    expect(host).not.toBeNull()
    expect(host?.shadowRoot).not.toBeNull()
    expect(within(toolbarRoot()).getByRole('button', { name: 'Open Simple RSS dev tools' })).toBeDefined()
  })

  it('simulates access gate states on /api/auth/status', async () => {
    window.history.replaceState(null, '', '/?data=typical&gate=unclaimed')
    await act(async () => {
      install()
    })
    expect(await (await window.fetch('/api/auth/status')).json()).toEqual({ claimed: false, authenticated: false })

    await act(async () => {
      updateConfig({ gateState: 'locked' })
    })
    expect(await (await window.fetch('/api/auth/status')).json()).toEqual({ claimed: true, authenticated: false })

    await act(async () => {
      updateConfig({ gateState: 'unreachable' })
    })
    await expect(window.fetch('/api/auth/status')).rejects.toThrow('Failed to fetch')
  })

  it('injects 503, offline, and write-only faults without breaking /api/auth/status', async () => {
    window.history.replaceState(null, '', '/?data=typical')
    await act(async () => {
      install()
    })

    await act(async () => {
      updateConfig({ fault: '503' })
    })
    expect((await window.fetch('/api/auth/status')).status).toBe(200)
    expect((await window.fetch('/api/digest')).status).toBe(503)

    await act(async () => {
      updateConfig({ fault: 'offline' })
    })
    await expect(window.fetch('/api/digest')).rejects.toThrow('Failed to fetch')

    await act(async () => {
      updateConfig({ fault: 'writes' })
    })
    expect((await window.fetch('/api/digest')).status).toBe(200)
    expect((await window.fetch('/api/library/1', { method: 'PUT' })).status).toBe(503)
  })

  it('aborts held requests cleanly and records API activity in the log', async () => {
    window.history.replaceState(null, '', '/?data=typical')
    await act(async () => {
      install()
    })

    await act(async () => {
      updateConfig({ latency: 'hold' })
    })
    const controller = new AbortController()
    const pending = window.fetch('/api/digest', { signal: controller.signal })
    expect(getDevSnapshot().requests[0]).toMatchObject({ method: 'GET', path: '/api/digest', outcome: 'held' })

    controller.abort()
    await expect(pending).rejects.toThrow()
    expect(getDevSnapshot().requests[0]).toMatchObject({ method: 'GET', path: '/api/digest', outcome: 'aborted' })
  })

  it('honours the legacy break-ui:slow storage key as 1.5s latency', async () => {
    sessionStorage.setItem('break-ui:slow', 'on')
    await act(async () => {
      install()
    })
    expect(getDevSnapshot().config.latency).toBe('1500')
  })

  it('expands, opens panels, toggles RTL live, and collapses via keyboard shortcut', async () => {
    window.history.replaceState(null, '', '/?data=worst')
    await act(async () => {
      install()
    })
    const ui = within(toolbarRoot())

    expect(ui.getByText('Worst')).toBeDefined()

    await act(async () => {
      fireEvent.click(ui.getByRole('button', { name: 'Open Simple RSS dev tools' }))
    })
    expect(ui.getByRole('button', { name: 'Data and states' })).toBeDefined()
    expect(ui.getByRole('button', { name: 'Network simulation' })).toBeDefined()
    expect(ui.getByRole('button', { name: 'Display controls' })).toBeDefined()

    await act(async () => {
      fireEvent.click(ui.getByRole('button', { name: 'Display controls' }))
    })
    const rtlButton = ui.getByRole('button', { name: 'RTL' })
    await act(async () => {
      fireEvent.click(rtlButton)
    })
    expect(document.documentElement.getAttribute('dir')).toBe('rtl')

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(ui.queryByRole('dialog')).toBeNull()

    await act(async () => {
      fireEvent.keyDown(document, { code: 'KeyD', altKey: true })
    })
    expect(ui.getByRole('button', { name: 'Open Simple RSS dev tools' })).toBeDefined()
  })
})
