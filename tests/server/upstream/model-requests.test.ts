import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { createLogger, type LogRecord } from '../../../src/server/logger.js'
import type { HttpClient } from '../../../src/server/upstream/http-client.js'
import { createNetworkHttpClient } from '../../../src/server/upstream/network-client.js'
import {
  createRetrieval,
  RETRIEVAL_PROFILES,
  type Retrieval,
  type RetrievalRequest,
} from '../../../src/server/upstream/retrieval.js'
import { UpstreamFixtures } from '../../support/upstream-fixtures.js'

const KEY = 'sk-or-v1-secret-key'
const MATERIAL = 'secret-material'
const COMPLETIONS = 'https://openrouter.ai/api/v1/chat/completions'
const KEY_CHECK = 'https://openrouter.ai/api/v1/key'
const JSON_ANSWER = { headers: { 'content-type': 'application/json' }, body: '{"ok":true}' }

function ask(url: string = COMPLETIONS): RetrievalRequest {
  return { url, operation: 'model', key: KEY, body: { text: MATERIAL } }
}

function check(url: string = KEY_CHECK): RetrievalRequest {
  return { url, operation: 'model-check', key: KEY }
}

interface Boundary {
  readonly retrieval: Retrieval
  readonly logs: readonly LogRecord[]
}

function boundary(httpClient: HttpClient): Boundary {
  const logs: LogRecord[] = []
  const retrieval = createRetrieval({
    httpClient,
    logger: createLogger({ level: 'debug', sink: (record) => logs.push(record) }),
    resolve: async () => ['93.184.216.34'],
    canonicalOrigin: new URL('https://reader.test'),
  })
  return { retrieval, logs }
}

interface Arrival {
  readonly method: string | undefined
  readonly url: string | undefined
  readonly headers: IncomingHttpHeaders
  readonly body: string
}

const closers: Array<() => Promise<void>> = []

async function openRouterStandIn(answers: boolean) {
  const arrivals: Arrival[] = []
  let connectionsClosed = 0
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const { method, url, headers } = request
      arrivals.push({ method, url, headers, body: Buffer.concat(chunks).toString('utf8') })
      if (!answers) return
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end('{"ok":true}')
    })
  })
  server.on('connection', (socket) =>
    socket.on('close', () => {
      connectionsClosed += 1
    }),
  )
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  )

  const { port } = server.address() as AddressInfo
  const network = createNetworkHttpClient()
  const httpClient: HttpClient = (request, connection) => {
    const { pathname } = new URL(request.url)
    return network(new Request(`http://127.0.0.1:${port}${pathname}`, request), {
      ...connection,
      addresses: ['127.0.0.1'],
    })
  }
  return { ...boundary(httpClient), arrivals, connectionsClosed: () => connectionsClosed }
}

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(closers.splice(0).map((close) => close()))
})

describe.each([
  { operation: 'model', requestTo: ask },
  { operation: 'model-check', requestTo: check },
])('the $operation destination', ({ requestTo }) => {
  it.each([
    'https://example.com/api/v1/key',
    'http://openrouter.ai/api/v1/key',
    'http://openrouter.ai:443/api/v1/key',
    'https://openrouter.ai:8443/api/v1/key',
    'https://api.openrouter.ai/api/v1/key',
    'https://openrouter.ai.example.com/api/v1/key',
    'https://openrouter.ai./api/v1/key',
    'https://openrouter.ai@example.com/api/v1/key',
    'https://someone@openrouter.ai/api/v1/key',
    'https://openr\u043Euter.ai/api/v1/key',
  ])('refuses %s before anything is sent', async (url) => {
    const upstream = new UpstreamFixtures()
    const { retrieval } = boundary(upstream.client)

    await expect(retrieval.retrieveBytes(requestTo(url))).resolves.toMatchObject({
      ok: false,
      code: 'blocked_destination',
    })
    expect(upstream.requests).toHaveLength(0)
  })

  it('accepts openrouter.ai with its default port written out', async () => {
    const upstream = new UpstreamFixtures().stub(KEY_CHECK, JSON_ANSWER)
    const { retrieval } = boundary(upstream.client)

    await expect(retrieval.retrieveBytes(requestTo('https://openrouter.ai:443/api/v1/key'))).resolves.toMatchObject({
      ok: true,
      status: 200,
    })
  })

  it('still refuses openrouter.ai when it resolves to a private address', async () => {
    const upstream = new UpstreamFixtures()
    const retrieval = createRetrieval({
      httpClient: upstream.client,
      logger: createLogger({ level: 'error', sink: () => {} }),
      resolve: async () => ['10.1.2.3'],
      canonicalOrigin: new URL('https://reader.test'),
    })

    await expect(retrieval.retrieveBytes(requestTo(KEY_CHECK))).resolves.toMatchObject({
      ok: false,
      code: 'blocked_destination',
    })
    expect(upstream.requests).toHaveLength(0)
  })

  it.each(['https://openrouter.ai/elsewhere', 'https://example.com/collect'])(
    'never follows a redirect to %s',
    async (location) => {
      const upstream = new UpstreamFixtures()
        .stub(KEY_CHECK, { status: 307, headers: { location } })
        .stub(location, JSON_ANSWER)
      const { retrieval } = boundary(upstream.client)

      await expect(retrieval.retrieveBytes(requestTo(KEY_CHECK))).resolves.toMatchObject({
        ok: false,
        code: 'too_many_redirects',
      })
      expect(upstream.requests.map((request) => request.url)).toEqual([KEY_CHECK])
    },
  )

  it('refuses an answer that is not JSON, and one past 1 MiB', async () => {
    const upstream = new UpstreamFixtures()
    const { retrieval } = boundary(upstream.client)

    upstream.stub(KEY_CHECK, { headers: { 'content-type': 'text/html' }, body: '<html></html>' })
    await expect(retrieval.retrieveBytes(requestTo(KEY_CHECK))).resolves.toMatchObject({
      code: 'unsupported_content_type',
    })

    upstream.stub(KEY_CHECK, { ...JSON_ANSWER, body: new Uint8Array(1024 * 1024) })
    await expect(retrieval.retrieveBytes(requestTo(KEY_CHECK))).resolves.toMatchObject({ ok: true })

    upstream.stub(KEY_CHECK, { ...JSON_ANSWER, body: new Uint8Array(1024 * 1024 + 1) })
    await expect(retrieval.retrieveBytes(requestTo(KEY_CHECK))).resolves.toMatchObject({ code: 'too_large' })
  })

  it.each([401, 402, 404])('carries the status of a %i answer', async (status) => {
    const upstream = new UpstreamFixtures().stub(KEY_CHECK, { ...JSON_ANSWER, status })
    const { retrieval } = boundary(upstream.client)

    await expect(retrieval.retrieveBytes(requestTo(KEY_CHECK))).resolves.toMatchObject({ code: 'http_error', status })
  })
})

describe('what arrives at OpenRouter', () => {
  it('is a POST of the JSON body with its byte length and the bearer key', async () => {
    const { retrieval, arrivals } = await openRouterStandIn(true)
    const body = { title: 'Größe 数学 🧮', count: 2 }

    const result = await retrieval.retrieveBytes({ url: COMPLETIONS, operation: 'model', key: KEY, body })

    expect(result).toMatchObject({ ok: true, status: 200 })
    expect(arrivals).toHaveLength(1)
    const [arrival] = arrivals
    expect(arrival).toMatchObject({
      method: 'POST',
      url: '/api/v1/chat/completions',
      headers: {
        authorization: `Bearer ${KEY}`,
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(JSON.stringify(body))),
        accept: 'application/json',
      },
    })
    expect(arrival?.headers).not.toHaveProperty('transfer-encoding')
    expect(JSON.parse(arrival?.body ?? '')).toEqual(body)
  })

  it('is a bodiless GET with the bearer key for a check', async () => {
    const { retrieval, arrivals } = await openRouterStandIn(true)

    await expect(retrieval.retrieveBytes(check())).resolves.toMatchObject({ ok: true })

    expect(arrivals).toMatchObject([
      { method: 'GET', url: '/api/v1/key', body: '', headers: { authorization: `Bearer ${KEY}` } },
    ])
    expect(arrivals[0]?.headers).not.toHaveProperty('content-type')
    expect(arrivals[0]?.headers).not.toHaveProperty('content-length')
  })

  it.each([
    { operation: 'model', request: ask() },
    { operation: 'model-check', request: check() },
  ])('closes the connection when a $operation request is cancelled in flight', async ({ request }) => {
    const { retrieval, arrivals, connectionsClosed } = await openRouterStandIn(false)
    const caller = new AbortController()
    const pending = retrieval.retrieveBytes({ ...request, signal: caller.signal })
    await expect.poll(() => arrivals.length).toBe(1)
    expect(connectionsClosed()).toBe(0)

    caller.abort()

    await expect(pending).resolves.toMatchObject({ ok: false, code: 'cancelled' })
    await expect.poll(connectionsClosed).toBe(1)
  })
})

describe('keeping the key and the body private', () => {
  const leak = new Error(`socket failed while sending Bearer ${KEY} with ${MATERIAL}`)

  const refusedConnection = Object.assign(new Error(leak.message), { code: 'ECONNREFUSED' })

  const outcomes: ReadonlyArray<{
    readonly name: string
    readonly httpClient: HttpClient
    readonly expected: { readonly ok: boolean; readonly code?: string; readonly reason?: string }
    readonly waitMs?: number
    readonly cancels?: boolean
  }> = [
    {
      name: 'a success',
      httpClient: async () => new Response('{}', { headers: { 'content-type': 'application/json' } }),
      expected: { ok: true },
    },
    {
      name: 'an HTTP error',
      httpClient: async () => new Response(leak.message, { status: 401 }),
      expected: { ok: false, code: 'http_error' },
    },
    {
      name: 'a thrown network error',
      httpClient: async () => {
        throw leak
      },
      expected: { ok: false, code: 'unavailable' },
    },
    {
      name: 'a refused connection, whose error code it does report',
      httpClient: async () => {
        throw refusedConnection
      },
      expected: { ok: false, code: 'unavailable', reason: 'upstream request failed with ECONNREFUSED' },
    },
    {
      name: 'an answer that breaks off',
      httpClient: async () =>
        new Response(
          new ReadableStream({
            pull: (controller) => controller.error(leak),
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
      expected: { ok: false, code: 'unavailable' },
    },
    {
      name: 'a timeout',
      httpClient: untilAborted,
      expected: { ok: false, code: 'timeout' },
      waitMs: RETRIEVAL_PROFILES.model.timeoutMs,
    },
    {
      name: 'a cancellation',
      httpClient: untilAborted,
      expected: { ok: false, code: 'cancelled' },
      cancels: true,
    },
  ]

  function untilAborted(request: Request): Promise<Response> {
    return new Promise((_resolve, reject) => {
      request.signal.addEventListener('abort', () => reject(leak), { once: true })
    })
  }

  describe.each([
    { operation: 'model', request: ask() },
    { operation: 'model-check', request: check() },
  ])('for a $operation request', ({ request }) => {
    it.each(outcomes)('says nothing of either after $name', async ({ httpClient, expected, waitMs, cancels }) => {
      vi.useFakeTimers()
      const { retrieval, logs } = boundary(httpClient)
      const caller = new AbortController()

      const pending = retrieval.retrieveBytes({ ...request, signal: caller.signal })
      await vi.advanceTimersByTimeAsync(waitMs ?? 0)
      if (cancels) caller.abort(leak)
      const result = await pending

      expect(result).toMatchObject(expected)
      expect(logs).toHaveLength(1)
      const said = JSON.stringify([logs, result.ok ? '' : result.reason])
      expect(said).not.toContain(KEY)
      expect(said).not.toContain(MATERIAL)
    })
  })

  it.each(['sk-or-\u200Bsecret', 'sk-or\r\nx-injected: secret', 'sk or secret', ''])(
    'refuses the unsendable key %j without sending or repeating it',
    async (key) => {
      const upstream = new UpstreamFixtures().stub(KEY_CHECK, JSON_ANSWER)
      const { retrieval, logs } = boundary(upstream.client)

      const result = await retrieval.retrieveBytes({ url: KEY_CHECK, operation: 'model-check', key })

      expect(result).toMatchObject({ ok: false, code: 'unavailable', reason: 'the key cannot be sent in a header' })
      expect(upstream.requests).toHaveLength(0)
      expect(logs).toHaveLength(1)
      expect(JSON.stringify(logs)).not.toContain('secret')
    },
  )
})

describe('background capacity', () => {
  const MODEL = RETRIEVAL_PROFILES.model.capacity

  function holding() {
    const started: string[] = []
    const release: Array<() => void> = []
    const { retrieval } = boundary(async (request) => {
      started.push(request.url)
      await new Promise<void>((resolve) => release.push(resolve))
      return new Response('', { status: 503 })
    })
    const outcomes: Array<Promise<unknown>> = []
    return {
      started,
      send: (request: RetrievalRequest) => {
        const outcome = retrieval.retrieveBytes(request)
        outcomes.push(outcome)
        return outcome
      },
      releaseNext: () => release.shift()?.(),
      finish: async () => {
        const all = Promise.all(outcomes)
        let finished = false
        void all.finally(() => {
          finished = true
        })
        await expect
          .poll(() => {
            for (const next of release.splice(0)) next()
            return finished
          })
          .toBe(true)
      },
    }
  }

  const page = (operation: 'gist' | 'feed' | 'reader' | 'image', name: string): RetrievalRequest => ({
    url: `https://example.com/${operation}/${name}`,
    operation,
  })

  it('leaves six slots for Feeds, the Reader and images while Stories holds all of its own', async () => {
    const { send, started, finish } = holding()
    for (let sent = 0; sent < MODEL.maxConcurrent; sent += 1) send(ask())
    send(page('gist', '1'))
    const background = MODEL.maxConcurrent + 1
    await expect.poll(() => started.length).toBe(background)

    const others = [
      page('feed', '1'),
      page('feed', '2'),
      page('reader', '1'),
      page('reader', '2'),
      page('image', '1'),
      page('image', '2'),
    ]
    for (const other of others) send(other)

    await expect.poll(() => started.slice(background).toSorted()).toEqual(others.map(({ url }) => url).toSorted())
    await finish()
  })

  it('runs a Settings check while every model slot is held', async () => {
    const { send, started, finish } = holding()
    for (let sent = 0; sent < MODEL.maxConcurrent; sent += 1) send(ask())
    await expect.poll(() => started.length).toBe(MODEL.maxConcurrent)

    send(check())

    await expect.poll(() => started).toContain(KEY_CHECK)
    await finish()
  })

  it.each([
    { operation: 'model', request: ask(), atOnce: MODEL.maxConcurrent, waiting: MODEL.maxQueued },
    { operation: 'model-check', request: check(), atOnce: 1, waiting: 1 },
    { operation: 'gist', request: page('gist', '1'), atOnce: 1, waiting: 1 },
  ])('sends $atOnce $operation at once and lets $waiting wait', async ({ request, atOnce, waiting }) => {
    const { send, started, releaseNext, finish } = holding()
    for (let sent = 0; sent < atOnce + waiting; sent += 1) send(request)

    await expect(send(request)).resolves.toMatchObject({ code: 'busy' })
    expect(started).toHaveLength(atOnce)

    releaseNext()
    await expect.poll(() => started.length).toBe(atOnce + 1)
    await finish()
  })
})

describe('a gist page', () => {
  it('is fetched as the Reader fetches one, following redirects to another public host', async () => {
    const upstream = new UpstreamFixtures()
      .stub('http://example.com/post', { status: 301, headers: { location: 'https://blog.example.net/post' } })
      .stub('https://blog.example.net/post', { headers: { 'content-type': 'text/html' }, body: '<p>Hello</p>' })
    const { retrieval } = boundary(upstream.client)

    await expect(retrieval.retrieveBytes({ url: 'http://example.com/post', operation: 'gist' })).resolves.toMatchObject(
      { ok: true, finalUrl: 'https://blog.example.net/post' },
    )
    expect(upstream.requests.map(({ method }) => method)).toEqual(['GET', 'GET'])
  })

  it('gives up at the Reader’s deadline, while a model request may take two minutes', async () => {
    vi.useFakeTimers()
    const upstream = new UpstreamFixtures()
      .stub('https://example.com/post', { delayMs: 10_001, headers: { 'content-type': 'text/html' } })
      .stub(KEY_CHECK, { ...JSON_ANSWER, delayMs: 10_001 })
      .stub(COMPLETIONS, { ...JSON_ANSWER, delayMs: 119_999 })
    const { retrieval } = boundary(upstream.client)

    const page = retrieval.retrieveBytes({ url: 'https://example.com/post', operation: 'gist' })
    const checked = retrieval.retrieveBytes(check())
    const answered = retrieval.retrieveBytes(ask())
    await vi.advanceTimersByTimeAsync(120_000)

    await expect(page).resolves.toMatchObject({ code: 'timeout' })
    await expect(checked).resolves.toMatchObject({ code: 'timeout' })
    await expect(answered).resolves.toMatchObject({ ok: true })
  })
})

describe('the request type', () => {
  it('lets only model carry a body, only the model operations a key, and neither of them validators', () => {
    type OperationsWith<Field extends string, Request = RetrievalRequest> = Request extends RetrievalRequest
      ? Field extends keyof Request
        ? Request['operation']
        : never
      : never

    expectTypeOf<OperationsWith<'body'>>().toEqualTypeOf<'model'>()
    expectTypeOf<OperationsWith<'key'>>().toEqualTypeOf<'model' | 'model-check'>()
    expectTypeOf<Extract<OperationsWith<'conditional'>, 'model' | 'model-check'>>().toBeNever()
  })
})
