import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  getDevSnapshot,
  initDevState,
  latencyMsOf,
  readInitialConfig,
  recordRequestEnd,
  recordRequestStart,
} from './dev-state.js'
import { DevToolbar } from './dev-toolbar.js'
import toolbarStyles from './dev-toolbar.css?inline'
import { answer, storiesIn } from './mock-data.js'

let mountedHost: HTMLElement | undefined
let mountedRoot: Root | undefined

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function waitWithAbort(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError())
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      if (timer !== undefined) clearTimeout(timer)
      reject(abortError())
    }
    const timer =
      Number.isFinite(ms) && ms > 0
        ? setTimeout(() => {
            signal?.removeEventListener('abort', onAbort)
            resolve()
          }, ms)
        : undefined
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function jsonResponse(json: string, status = 200): Response {
  return new Response(json, {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function mountToolbar(): void {
  if (mountedRoot) {
    mountedRoot.unmount()
    mountedRoot = undefined
  }
  if (mountedHost) {
    mountedHost.remove()
    mountedHost = undefined
  }

  const host = document.createElement('div')
  host.setAttribute('aria-label', 'Dev data')
  host.setAttribute('data-simple-rss-dev', '')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = toolbarStyles
  const mount = document.createElement('div')
  shadow.append(style, mount)
  document.body.append(host)

  const root = createRoot(mount)
  root.render(createElement(DevToolbar, { host }))
  mountedHost = host
  mountedRoot = root
}

export function install(): void {
  initDevState(readInitialConfig())
  mountToolbar()

  const realFetch = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init)

    const { dataset, storiesState, gateState, latency, fault } = getDevSnapshot().config
    const isAuthStatus = url.pathname === '/api/auth/status'
    const isHeld =
      (!isAuthStatus && latency === 'hold') || (url.pathname === '/api/stories' && storiesState === 'loading')
    const requestId = recordRequestStart(method, url.pathname + url.search, isHeld)
    const started = performance.now()
    const elapsed = () => performance.now() - started

    if (isAuthStatus && gateState !== 'none') {
      if (gateState === 'unreachable') {
        recordRequestEnd(requestId, 'fault', null, elapsed())
        throw new TypeError('Failed to fetch')
      }
      recordRequestEnd(requestId, 'mock', 200, elapsed())
      return jsonResponse(JSON.stringify({ claimed: gateState === 'locked', authenticated: false }))
    }

    if (!isAuthStatus && latency !== '0') {
      try {
        await waitWithAbort(latencyMsOf(latency), signal)
      } catch (error) {
        recordRequestEnd(requestId, 'aborted', null, elapsed())
        throw error
      }
    }

    if (url.pathname === '/api/stories' && storiesState !== undefined) {
      if (storiesState === 'loading') {
        try {
          await waitWithAbort(Number.POSITIVE_INFINITY, signal)
        } catch (error) {
          recordRequestEnd(requestId, 'aborted', null, elapsed())
          throw error
        }
      }
      if (storiesState === 'unavailable') {
        recordRequestEnd(requestId, 'fault', 503, elapsed())
        return new Response(null, { status: 503 })
      }
      if (storiesState === 'unreachable') {
        recordRequestEnd(requestId, 'fault', null, elapsed())
        throw new TypeError('Failed to fetch')
      }
    }

    if (!isAuthStatus && fault !== 'none') {
      if (fault === '503') {
        recordRequestEnd(requestId, 'fault', 503, elapsed())
        return new Response(null, { status: 503 })
      }
      if (fault === 'offline') {
        recordRequestEnd(requestId, 'fault', null, elapsed())
        throw new TypeError('Failed to fetch')
      }
      if (fault === 'writes' && method !== 'GET' && method !== 'HEAD') {
        recordRequestEnd(requestId, 'fault', 503, elapsed())
        return new Response(null, { status: 503 })
      }
    }

    if (dataset === 'demo' && storiesState !== undefined) {
      if (url.pathname === '/api/feeds' && storiesState === 'no-feeds') {
        recordRequestEnd(requestId, 'mock', 200, elapsed())
        return jsonResponse(JSON.stringify({ subscriptions: [] }))
      }
      if (url.pathname === '/api/stories') {
        recordRequestEnd(requestId, 'mock', 200, elapsed())
        return jsonResponse(JSON.stringify(storiesIn(storiesState, 'typical')))
      }
    }

    const body = dataset === 'demo' ? undefined : answer(dataset, storiesState, method, url.pathname, url.searchParams)
    if (body !== undefined) {
      recordRequestEnd(requestId, 'mock', 200, elapsed())
      return jsonResponse(JSON.stringify(body))
    }

    try {
      const response = await realFetch(input, init)
      recordRequestEnd(requestId, 'live', response.status, elapsed())
      return response
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === 'AbortError'
      recordRequestEnd(requestId, aborted ? 'aborted' : 'fault', null, elapsed())
      throw error
    }
  }
}
