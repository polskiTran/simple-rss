import type { ResolveAddresses } from '../../src/server/upstream/destination.js'
import type { HttpClient } from '../../src/server/upstream/http-client.js'

const STUBBED_HOST_ADDRESS = '93.184.216.34'

export interface FixtureResponse {
  readonly status?: number
  readonly headers?: Record<string, string>
  readonly body?: string | Uint8Array | ReadableStream<Uint8Array>
  readonly delayMs?: number
  readonly heldUntil?: Promise<void>
}

export interface RecordedRequest {
  readonly method: string
  readonly url: string
  readonly headers: Record<string, string>
  readonly body: string | undefined
  readonly addresses: readonly string[]
}

export class UpstreamFixtures {
  readonly #responses = new Map<string, FixtureResponse | ((request: RecordedRequest) => FixtureResponse)>()
  readonly #requests: RecordedRequest[] = []
  readonly #aborted: string[] = []

  stub(url: string, response: FixtureResponse): this {
    this.#responses.set(url, response)
    return this
  }

  stubDynamic(url: string, respond: (request: RecordedRequest) => FixtureResponse): this {
    this.#responses.set(url, respond)
    return this
  }

  get requests(): readonly RecordedRequest[] {
    return this.#requests
  }

  requestsTo(url: string): readonly RecordedRequest[] {
    return this.#requests.filter((request) => request.url === url)
  }

  get aborted(): readonly string[] {
    return this.#aborted
  }

  get resolve(): ResolveAddresses {
    return async (hostname) => {
      const known = [...this.#responses.keys()].some((url) => safeHostname(url) === hostname)
      return known ? [STUBBED_HOST_ADDRESS] : []
    }
  }

  get client(): HttpClient {
    return async (request, { addresses, onTimings }) => {
      const askedAt = performance.now()
      const recorded: RecordedRequest = {
        method: request.method,
        url: request.url,
        headers: Object.fromEntries(request.headers.entries()),
        body: request.body === null ? undefined : await request.text(),
        addresses,
      }
      this.#requests.push(recorded)

      const stubbed = this.#responses.get(request.url)
      if (!stubbed) {
        throw new Error(
          `No upstream fixture for ${request.method} ${request.url}. ` +
            `Stub it with upstream.stub(url, { body }) — tests never reach the network.`,
        )
      }

      const {
        status = 200,
        headers = {},
        body = '',
        delayMs,
        heldUntil,
      } = typeof stubbed === 'function' ? stubbed(recorded) : stubbed
      const signal = request.signal
      signal?.addEventListener('abort', () => this.#aborted.push(request.url), { once: true })

      if (signal?.aborted) throw abortReason(signal)
      if (delayMs !== undefined) await this.#hold(delayMs, signal)
      if (heldUntil) await released(heldUntil, signal)

      const carriesBody = status !== 204 && status !== 205 && status !== 304
      onTimings?.({ connectionReused: true, ttfbMs: performance.now() - askedAt })
      return new Response(carriesBody ? (body as BodyInit) : null, { status, headers })
    }
  }

  async #hold(delayMs: number, signal: AbortSignal | null): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      }, delayMs)

      function onAbort(): void {
        clearTimeout(timer)
        reject(abortReason(signal))
      }

      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }
}

function released(held: Promise<void>, signal: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(abortReason(signal)), { once: true })
    held.then(resolve, reject)
  })
}

export function chunkedBody(chunks: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  let index = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index]
      index += 1
      if (chunk === undefined) controller.close()
      else controller.enqueue(chunk)
    },
  })
}

export interface PacedBodyOptions {
  readonly gapMs: number
  readonly ends?: boolean
}

export function pacedBody(chunks: readonly Uint8Array[], options: PacedBodyOptions): ReadableStream<Uint8Array> {
  let index = 0
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      await new Promise((resolve) => setTimeout(resolve, options.gapMs))
      const chunk = chunks[index]
      index += 1
      if (chunk !== undefined) controller.enqueue(chunk)
      else if (options.ends ?? true) controller.close()
      else await new Promise(() => {})
    },
  })
}

function safeHostname(url: string): string | undefined {
  try {
    return new URL(url).hostname
  } catch {
    return undefined
  }
}

function abortReason(signal: AbortSignal | null): unknown {
  return signal?.reason ?? new DOMException('The operation was aborted', 'AbortError')
}
