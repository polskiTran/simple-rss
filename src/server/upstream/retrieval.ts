import { MAX_FEED_SIZE_MIB } from '../../shared/api.js'
import type { JsonValue } from '../../shared/json.js'
import { VERSION } from '../version.js'
import type { LogFields, Logger } from '../logger.js'
import {
  ResolutionCapacityError,
  systemResolver,
  validateDestination,
  type DestinationPolicy,
  type ResolveAddresses,
} from './destination.js'
import { elapsedMs } from '../monotonic.js'
import { HttpClientError, type HttpClient, type HttpTimings } from './http-client.js'
import { createNetworkHttpClient } from './network-client.js'

const MAX_REDIRECTS = 5

const OPENROUTER_ORIGIN = 'https://openrouter.ai'

export type RetrievalOperation = RetrievalRequest['operation']

export interface RetrievalCapacity {
  readonly maxConcurrent: number
  readonly maxQueued: number
}

export interface RetrievalProfile {
  readonly accept: readonly string[]
  readonly maxBytes: number
  readonly timeoutMs: number
  readonly bodyTimeoutMs: number
  readonly capacity: RetrievalCapacity
  readonly maxRedirects: number
  readonly requiredOrigin?: string
}

const FEED_MEDIA_TYPES = ['application/rss+xml', 'application/atom+xml', 'application/xml', 'text/xml']

const WEBPAGE_LIMITS = {
  accept: ['text/html', 'application/xhtml+xml'],
  maxBytes: 5 * 1024 * 1024,
  timeoutMs: 10_000,
  bodyTimeoutMs: 30_000,
  maxRedirects: MAX_REDIRECTS,
}

const OPENROUTER_LIMITS = {
  accept: ['application/json'],
  maxBytes: 1024 * 1024,
  maxRedirects: 0,
  requiredOrigin: OPENROUTER_ORIGIN,
}

export const RETRIEVAL_PROFILES = {
  feed: {
    accept: FEED_MEDIA_TYPES,
    maxBytes: MAX_FEED_SIZE_MIB * 1024 * 1024,
    timeoutMs: 10_000,
    bodyTimeoutMs: 60_000,
    capacity: { maxConcurrent: 4, maxQueued: 24 },
    maxRedirects: MAX_REDIRECTS,
  },
  discovery: {
    accept: [...FEED_MEDIA_TYPES, 'text/html', 'application/xhtml+xml'],
    maxBytes: MAX_FEED_SIZE_MIB * 1024 * 1024,
    timeoutMs: 10_000,
    bodyTimeoutMs: 60_000,
    capacity: { maxConcurrent: 2, maxQueued: 8 },
    maxRedirects: MAX_REDIRECTS,
  },
  reader: {
    ...WEBPAGE_LIMITS,
    capacity: { maxConcurrent: 4, maxQueued: 16 },
  },
  gist: {
    ...WEBPAGE_LIMITS,
    capacity: { maxConcurrent: 1, maxQueued: 1 },
  },
  image: {
    accept: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'],
    maxBytes: 5 * 1024 * 1024,
    timeoutMs: 10_000,
    bodyTimeoutMs: 30_000,
    capacity: { maxConcurrent: 4, maxQueued: 16 },
    maxRedirects: MAX_REDIRECTS,
  },
  model: {
    ...OPENROUTER_LIMITS,
    timeoutMs: 120_000,
    bodyTimeoutMs: 120_000,
    capacity: { maxConcurrent: 8, maxQueued: 2 },
  },
  'model-check': {
    ...OPENROUTER_LIMITS,
    timeoutMs: 10_000,
    bodyTimeoutMs: 10_000,
    capacity: { maxConcurrent: 1, maxQueued: 1 },
  },
} satisfies Readonly<Record<RetrievalOperation, RetrievalProfile>>

const KEPT_FROM_BACKGROUND_WORK = 6

const DEFAULT_CAPACITY: RetrievalCapacity = {
  maxConcurrent:
    KEPT_FROM_BACKGROUND_WORK +
    RETRIEVAL_PROFILES.model.capacity.maxConcurrent +
    RETRIEVAL_PROFILES.gist.capacity.maxConcurrent,
  maxQueued: 32,
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

const USER_AGENT = `simple-rss/${VERSION}`

const VISIBLE_ASCII = /^[\x21-\x7e]+$/

const ERROR_CODE = /^[A-Z][A-Z0-9_]*$/

export type RetrievalFailureCode =
  | 'invalid_url'
  | 'blocked_destination'
  | 'unresolvable_host'
  | 'invalid_redirect'
  | 'too_many_redirects'
  | 'redirect_loop'
  | 'unsupported_content_type'
  | 'unsupported_content_encoding'
  | 'too_large'
  | 'http_error'
  | 'timeout'
  | 'body_timeout'
  | 'cancelled'
  | 'busy'
  | 'unavailable'

interface RequestBasics {
  readonly url: string | URL
  readonly signal?: AbortSignal
  readonly trace?: string
}

export interface PublisherRequest extends RequestBasics {
  readonly operation: 'feed' | 'discovery' | 'reader' | 'image' | 'gist'
  readonly conditional?: { readonly etag: string | null; readonly lastModified: string | null }
}

export interface ModelRequest extends RequestBasics {
  readonly operation: 'model'
  readonly key: string
  readonly body: JsonValue
}

export interface ModelCheckRequest extends RequestBasics {
  readonly operation: 'model-check'
  readonly key: string
}

export type RetrievalRequest = PublisherRequest | ModelRequest | ModelCheckRequest

export interface RetrievalSuccess {
  readonly ok: true
  readonly status: number
  readonly finalUrl: string
  readonly contentType: string
  readonly charset: string | undefined
  readonly etag: string | null
  readonly lastModified: string | null
  readonly notModified: boolean
  readonly body: ReadableStream<Uint8Array>
}

export interface RetrievalFailure {
  readonly ok: false
  readonly code: RetrievalFailureCode
  readonly reason: string
  readonly status?: number
}

export type RetrievalResult = RetrievalSuccess | RetrievalFailure

export function neverReachedPublisher(failure: RetrievalFailure): boolean {
  return failure.code === 'cancelled' || failure.code === 'busy'
}

export interface RetrievalBytes extends Omit<RetrievalSuccess, 'body'> {
  readonly bytes: Uint8Array<ArrayBuffer>
}

export type RetrievalBytesResult = RetrievalBytes | RetrievalFailure

export interface Retrieval {
  retrieve(request: RetrievalRequest): Promise<RetrievalResult>
  retrieveBytes(request: RetrievalRequest): Promise<RetrievalBytesResult>
}

interface RetrievalOptions {
  readonly httpClient: HttpClient
  readonly logger: Logger
  readonly resolve?: ResolveAddresses
  readonly canonicalOrigin: URL
  readonly allowBenchmarkAddresses?: boolean
  readonly capacity?: RetrievalCapacity
  readonly operationCapacity?: Partial<Record<RetrievalOperation, RetrievalCapacity>>
}

export class RetrievalError extends Error {
  readonly code: RetrievalFailureCode

  constructor(code: RetrievalFailureCode, message: string) {
    super(message)
    this.name = 'RetrievalError'
    this.code = code
  }
}

export function createRetrieval(options: RetrievalOptions): Retrieval {
  const logger = options.logger.child({ component: 'upstream' })
  const sharedCapacity = options.capacity ?? DEFAULT_CAPACITY
  const resolver = new BoundedResolver(options.resolve ?? systemResolver, sharedCapacity)
  const policy: DestinationPolicy = {
    resolve: resolver.resolve,
    canonicalOrigin: options.canonicalOrigin,
    allowBenchmarkAddresses: options.allowBenchmarkAddresses === true,
  }
  const shared = new ConcurrencyGate(sharedCapacity)
  const operationGates = {
    feed: new ConcurrencyGate(options.operationCapacity?.feed ?? RETRIEVAL_PROFILES.feed.capacity),
    discovery: new ConcurrencyGate(options.operationCapacity?.discovery ?? RETRIEVAL_PROFILES.discovery.capacity),
    reader: new ConcurrencyGate(options.operationCapacity?.reader ?? RETRIEVAL_PROFILES.reader.capacity),
    image: new ConcurrencyGate(options.operationCapacity?.image ?? RETRIEVAL_PROFILES.image.capacity),
    gist: new ConcurrencyGate(options.operationCapacity?.gist ?? RETRIEVAL_PROFILES.gist.capacity),
    model: new ConcurrencyGate(options.operationCapacity?.model ?? RETRIEVAL_PROFILES.model.capacity),
    'model-check': new ConcurrencyGate(
      options.operationCapacity?.['model-check'] ?? RETRIEVAL_PROFILES['model-check'].capacity,
    ),
  } satisfies Record<RetrievalOperation, ConcurrencyGate>

  const retrieve = (request: RetrievalRequest): Promise<RetrievalResult> =>
    run(request, {
      httpClient: options.httpClient,
      logger,
      policy,
      gates: [operationGates[request.operation], shared],
    })

  return {
    retrieve,
    retrieveBytes: async (request) => collect(await retrieve(request)),
  }
}

export function createNetworkRetrieval(options: {
  readonly logger: Logger
  readonly canonicalOrigin: URL
  readonly allowBenchmarkAddresses?: boolean
}): Retrieval {
  return createRetrieval({
    httpClient: createNetworkHttpClient(),
    logger: options.logger,
    canonicalOrigin: options.canonicalOrigin,
    allowBenchmarkAddresses: options.allowBenchmarkAddresses === true,
  })
}

type Abandonment = 'timeout' | 'body_timeout' | 'cancelled'

function abandonmentReason(kind: Abandonment): string {
  if (kind === 'timeout') return 'no answer in time'
  if (kind === 'body_timeout') return 'the answer did not finish arriving in time'
  return 'caller abandoned the retrieval'
}

interface RunContext {
  readonly httpClient: HttpClient
  readonly logger: Logger
  readonly policy: DestinationPolicy
  readonly gates: readonly ConcurrencyGate[]
}

interface Phases {
  queueMs?: number
  dnsMs?: number
  connectionReused?: boolean
  connectMs?: number
  tlsMs?: number
  ttfbMs?: number
  bodyMs?: number
  bytes?: number
}

async function run(request: RetrievalRequest, context: RunContext): Promise<RetrievalResult> {
  const startedAt = performance.now()
  const phases: Phases = {}
  let redirects = 0
  const profile: RetrievalProfile = RETRIEVAL_PROFILES[request.operation]
  const { maxBytes, timeoutMs, bodyTimeoutMs, accept, maxRedirects, requiredOrigin } = profile
  const policy: DestinationPolicy = { ...context.policy, requiredOrigin }
  const key = keyOf(request)
  const explain = key === undefined ? describe : describeByCode

  const controller = new AbortController()
  let abandoned: Abandonment | undefined
  const abort = (kind: Abandonment, message: string) => {
    abandoned ??= kind
    controller.abort(new RetrievalError(kind, message))
  }

  let timer = setTimeout(() => abort('timeout', `no answer within ${timeoutMs}ms`), timeoutMs)

  const startBodyDeadline = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => abort('body_timeout', `body unfinished after ${bodyTimeoutMs}ms`), bodyTimeoutMs)
  }

  const onCancel = () => abort('cancelled', 'caller abandoned the retrieval')
  request.signal?.addEventListener('abort', onCancel, { once: true })

  let entered = 0
  let settled = false

  const settle = (): void => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    request.signal?.removeEventListener('abort', onCancel)
    for (let index = entered - 1; index >= 0; index -= 1) context.gates[index]?.leave()
  }

  const log = (event: string, fields: LogFields): void => {
    const level = event === 'upstream.retrieval_completed' ? 'debug' : 'warn'
    context.logger[level](event, {
      operation: request.operation,
      ...(request.trace === undefined ? {} : { trace: request.trace }),
      ...phases,
      redirects,
      ...fields,
      durationMs: elapsedMs(startedAt),
    })
  }

  const fail = (
    code: RetrievalFailureCode,
    reason: string,
    fields: LogFields = {},
    status?: number,
  ): RetrievalFailure => {
    settle()
    log('upstream.retrieval_failed', { code, reason, ...fields })
    return { ok: false, code, reason, ...(status === undefined ? {} : { status }) }
  }

  if (request.signal?.aborted) return fail('cancelled', 'caller abandoned the retrieval')
  if (key !== undefined && !VISIBLE_ASCII.test(key)) return fail('unavailable', 'the key cannot be sent in a header')

  const headers = requestHeaders(accept, request)
  const outgoing =
    request.operation === 'model' ? { method: 'POST', body: JSON.stringify(request.body) } : { method: 'GET' }

  const queueStartedAt = performance.now()
  for (const gate of context.gates) {
    switch (await gate.enter(controller.signal)) {
      case 'entered':
        entered += 1
        break
      case 'full':
      case 'aborted':
        phases.queueMs = elapsedMs(queueStartedAt)
        return abandoned
          ? fail(abandoned, `gave up waiting for a retrieval slot`)
          : fail('busy', 'no retrieval slot available')
    }
  }
  phases.queueMs = elapsedMs(queueStartedAt)

  let target: string | URL = request.url
  const visited = new Set<string>()

  const recordConnection = (connection: HttpTimings): void => {
    delete phases.connectMs
    delete phases.tlsMs
    delete phases.ttfbMs
    phases.connectionReused = connection.connectionReused
    if (connection.connectMs !== undefined) phases.connectMs = connection.connectMs
    if (connection.tlsMs !== undefined) phases.tlsMs = connection.tlsMs
    if (connection.ttfbMs !== undefined) phases.ttfbMs = connection.ttfbMs
  }

  for (; ; redirects += 1) {
    const dnsStartedAt = performance.now()
    const destination = await validateDestination(target, policy, controller.signal)
    phases.dnsMs = (phases.dnsMs ?? 0) + elapsedMs(dnsStartedAt)
    if (abandoned) return fail(abandoned, abandonmentReason(abandoned))
    if (!destination.ok) return fail(destination.code, destination.reason)

    const { url, addresses } = destination
    if (visited.has(url.href)) {
      return fail('redirect_loop', 'redirect returned to a URL already visited', { host: url.host })
    }
    visited.add(url.href)

    let response: Response
    try {
      response = await context.httpClient(
        new Request(url, { ...outgoing, headers, redirect: 'manual', signal: controller.signal }),
        { addresses, onTimings: recordConnection },
      )
    } catch (error) {
      if (abandoned) return fail(abandoned, abandonmentReason(abandoned), { host: url.host })
      if (error instanceof HttpClientError) return fail(error.code, error.message, { host: url.host })
      return fail('unavailable', explain(error), { host: url.host })
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      await discard(response)
      const location = response.headers.get('location')
      if (!location) {
        return fail('invalid_redirect', `${response.status} without a location`, { host: url.host })
      }
      if (redirects >= maxRedirects) {
        controller.abort(new RetrievalError('too_many_redirects', 'redirect limit reached'))
        return fail(
          'too_many_redirects',
          maxRedirects === 0 ? 'redirects are refused' : `more than ${maxRedirects} redirects`,
          { host: url.host },
        )
      }

      try {
        target = new URL(location, url)
      } catch {
        return fail('invalid_redirect', 'unparseable redirect location', { host: url.host })
      }
      continue
    }

    const answered = { host: url.host, path: url.pathname, status: response.status }

    if (response.status === 304) {
      await discard(response)
      settle()
      log('upstream.retrieval_completed', { ...answered, bytes: 0, notModified: true })
      return {
        ok: true,
        status: 304,
        finalUrl: url.href,
        contentType: '',
        charset: undefined,
        etag: response.headers.get('etag'),
        lastModified: response.headers.get('last-modified'),
        notModified: true,
        body: emptyStream(),
      }
    }

    if (!response.ok) {
      await discard(response)
      controller.abort(new RetrievalError('http_error', `upstream answered ${response.status}`))
      return fail('http_error', `upstream answered ${response.status}`, answered, response.status)
    }

    const contentType = mediaType(response.headers.get('content-type'))
    if (!accepted(contentType, accept)) {
      await discard(response)
      controller.abort(new RetrievalError('unsupported_content_type', 'unusable content type'))
      return fail('unsupported_content_type', contentType ? `content type ${contentType}` : 'no content type', answered)
    }

    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > maxBytes) {
      await discard(response)
      controller.abort(new RetrievalError('too_large', 'declared length above the ceiling'))
      return fail('too_large', `declared ${declared} bytes above the ${maxBytes} ceiling`, answered)
    }

    startBodyDeadline()
    const bodyStartedAt = performance.now()
    return {
      ok: true,
      status: response.status,
      finalUrl: url.href,
      contentType,
      charset: charsetOf(response.headers.get('content-type')),
      etag: response.headers.get('etag'),
      lastModified: response.headers.get('last-modified'),
      notModified: false,
      body: boundedBody(response, {
        maxBytes,
        signal: controller.signal,
        abandonedKind: () => abandoned,
        explain,
        abort: (error) => controller.abort(error),
        finish: (bytes, error) => {
          phases.bodyMs = elapsedMs(bodyStartedAt)
          phases.bytes = bytes
          settle()
          if (error) log('upstream.retrieval_failed', { ...answered, code: error.code, reason: error.message, bytes })
          else log('upstream.retrieval_completed', { ...answered, bytes, notModified: false })
        },
      }),
    }
  }
}

interface BoundedBodyOptions {
  readonly maxBytes: number
  readonly signal: AbortSignal
  readonly abandonedKind: () => Abandonment | undefined
  readonly explain: (cause: unknown) => string
  readonly abort: (error: RetrievalError) => void
  readonly finish: (bytes: number, error: RetrievalError | undefined) => void
}

function boundedBody(response: Response, options: BoundedBodyOptions): ReadableStream<Uint8Array> {
  const source = response.body
  if (!source) {
    options.finish(0, undefined)
    return emptyStream()
  }

  const reader = source.getReader()
  let seen = 0
  let done = false
  let sink: ReadableStreamDefaultController<Uint8Array> | undefined

  const stop = (error: RetrievalError | undefined): void => {
    if (done) return
    done = true
    if (error) options.abort(error)
    void reader.cancel(error).catch(() => {})
    if (error) sink?.error(error)
    options.finish(seen, error)
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      sink = controller
    },
    async pull(controller) {
      try {
        const chunk = await reader.read()
        if (chunk.done) {
          if (!done) {
            done = true
            options.finish(seen, undefined)
          }
          controller.close()
          return
        }

        seen += chunk.value.byteLength
        if (seen > options.maxBytes) {
          stop(new RetrievalError('too_large', `body passed the ${options.maxBytes} byte ceiling`))
          return
        }

        controller.enqueue(chunk.value)
      } catch (cause) {
        const abandoned = options.abandonedKind()
        stop(
          cause instanceof RetrievalError
            ? cause
            : new RetrievalError(abandoned ?? 'unavailable', options.explain(cause)),
        )
      }
    },
    cancel(reason) {
      stop(reason instanceof RetrievalError ? reason : new RetrievalError('cancelled', 'body was cancelled'))
    },
  })

  const abandon = (): void => {
    const reason = options.signal.reason
    stop(
      reason instanceof RetrievalError
        ? reason
        : new RetrievalError(options.abandonedKind() ?? 'cancelled', 'the retrieval was abandoned'),
    )
  }
  if (options.signal.aborted) abandon()
  else options.signal.addEventListener('abort', abandon, { once: true })

  return stream
}

async function collect(result: RetrievalResult): Promise<RetrievalBytesResult> {
  if (!result.ok) return result

  const chunks: Uint8Array[] = []
  let total = 0

  try {
    const reader = result.body.getReader()
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      chunks.push(chunk.value)
      total += chunk.value.byteLength
    }
  } catch (error) {
    const code = error instanceof RetrievalError ? error.code : 'unavailable'
    return { ok: false, code, reason: describe(error) }
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  const { body: _body, ...rest } = result
  return { ...rest, bytes }
}

function keyOf(request: RetrievalRequest): string | undefined {
  return request.operation === 'model' || request.operation === 'model-check' ? request.key : undefined
}

function requestHeaders(accept: readonly string[], request: RetrievalRequest): Headers {
  const headers = new Headers({ accept: accept.join(', '), 'user-agent': USER_AGENT })
  if (request.operation === 'model' || request.operation === 'model-check') {
    headers.set('authorization', `Bearer ${request.key}`)
    if (request.operation === 'model') headers.set('content-type', 'application/json')
    return headers
  }

  const { conditional } = request
  if (conditional?.etag) headers.set('if-none-match', conditional.etag)
  if (conditional?.lastModified) headers.set('if-modified-since', conditional.lastModified)
  return headers
}

function mediaType(contentType: string | null): string {
  return (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
}

function charsetOf(contentType: string | null): string | undefined {
  const charset = /;\s*charset\s*=\s*"?([\w-]+)"?/i.exec(contentType ?? '')?.[1]
  return charset?.toLowerCase()
}

function accepted(contentType: string, accept: readonly string[]): boolean {
  if (contentType === '') return false
  return accept.some((allowed) => allowed.trim().toLowerCase() === contentType)
}

async function discard(response: Response): Promise<void> {
  try {
    await response.body?.cancel()
  } catch {}
}

function emptyStream(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close()
    },
  })
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message
  return 'upstream request failed'
}

function describeByCode(cause: unknown): string {
  const code = cause instanceof Error && 'code' in cause ? String(cause.code) : ''
  return ERROR_CODE.test(code) ? `upstream request failed with ${code}` : 'upstream request failed'
}

type GateAdmission = 'entered' | 'full' | 'aborted'

class ConcurrencyGate {
  readonly #limit: number
  readonly #queueLimit: number
  readonly #waiting: Array<(admission: GateAdmission) => void> = []
  #active = 0

  constructor({ maxConcurrent, maxQueued }: RetrievalCapacity) {
    if (
      !Number.isSafeInteger(maxConcurrent) ||
      maxConcurrent < 1 ||
      !Number.isSafeInteger(maxQueued) ||
      maxQueued < 0
    ) {
      throw new Error('retrieval capacity must use finite non-negative integers')
    }
    this.#limit = maxConcurrent
    this.#queueLimit = maxQueued
  }

  async enter(signal: AbortSignal): Promise<GateAdmission> {
    if (this.#active < this.#limit) {
      this.#active += 1
      return 'entered'
    }
    if (signal.aborted) return 'aborted'
    if (this.#waiting.length >= this.#queueLimit) return 'full'

    return new Promise<GateAdmission>((resolve) => {
      const settle = (admission: GateAdmission): void => {
        signal.removeEventListener('abort', onAbort)
        const index = this.#waiting.indexOf(settle)
        if (index !== -1) this.#waiting.splice(index, 1)
        resolve(admission)
      }
      const onAbort = (): void => settle('aborted')

      signal.addEventListener('abort', onAbort, { once: true })
      this.#waiting.push(settle)
    })
  }

  leave(): void {
    const next = this.#waiting.shift()
    if (next) next('entered')
    else this.#active = Math.max(0, this.#active - 1)
  }
}

class BoundedResolver {
  readonly #resolve: ResolveAddresses
  readonly #gate: ConcurrencyGate

  constructor(resolve: ResolveAddresses, capacity: RetrievalCapacity) {
    this.#resolve = resolve
    this.#gate = new ConcurrencyGate(capacity)
  }

  readonly resolve: ResolveAddresses = async (hostname, signal) => {
    switch (await this.#gate.enter(signal)) {
      case 'aborted':
        throw signal.reason
      case 'full':
        throw new ResolutionCapacityError()
      case 'entered':
        break
    }

    const resolution = Promise.resolve().then(() => this.#resolve(hostname, signal))
    void resolution.finally(() => this.#gate.leave()).catch(() => {})

    if (signal.aborted) throw signal.reason
    return new Promise<readonly string[]>((resolve, reject) => {
      const onAbort = (): void => reject(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
      resolution.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
    })
  }
}
