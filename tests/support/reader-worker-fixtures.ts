import { randomUUID } from 'node:crypto'
import { BroadcastChannel } from 'node:worker_threads'
import { z } from 'zod'
import type { LogRecord } from '../../src/server/logger.js'

export class ReaderWorkerFixtures {
  readonly url: URL
  readonly #channel: BroadcastChannel
  readonly #ready = Promise.withResolvers<void>()
  readonly #armed: (() => void)[] = []

  constructor() {
    const channel = `reader-worker-fixture-${randomUUID()}`
    this.url = new URL(`./reader-worker-fixtures.worker.ts?channel=${channel}`, import.meta.url)
    this.#channel = new BroadcastChannel(channel)
    this.#channel.unref()
    this.#channel.onmessage = (event) => {
      const message = fixtureAckSchema.parse((event as { data: unknown }).data)
      if (message.kind === 'ready') this.#ready.resolve()
      if (message.kind === 'armed') this.#armed.shift()?.()
    }
  }

  holdNext(): Promise<{ entered: Promise<void>; release: () => void }> {
    return this.#holdNext('hold')
  }

  holdNextBeforeItStarts(): Promise<{ entered: Promise<void>; release: () => void }> {
    return this.#holdNext('hold-before-start')
  }

  async #holdNext(kind: 'hold' | 'hold-before-start'): Promise<{ entered: Promise<void>; release: () => void }> {
    const held = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT))
    const entered = waitForValue(held, 1)
    await this.#arm({ kind, state: held.buffer })
    return {
      entered,
      release: () => {
        Atomics.store(held, 0, 2)
        Atomics.notify(held, 0)
      },
    }
  }

  async crashNext(): Promise<void> {
    await this.#arm({ kind: 'crash' })
  }

  async #arm(directive: ReaderWorkerFixtureDirective): Promise<void> {
    await this.#ready.promise
    const armed = Promise.withResolvers<void>()
    this.#armed.push(armed.resolve)
    this.#channel.postMessage(directive)
    await armed.promise
  }
}

export const readerWorkerFixtureDirectiveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['hold', 'hold-before-start']), state: z.instanceof(SharedArrayBuffer) }),
  z.object({ kind: z.literal('crash') }),
])

export type ReaderWorkerFixtureDirective = z.infer<typeof readerWorkerFixtureDirectiveSchema>

const fixtureAckSchema = z.object({ kind: z.enum(['ready', 'armed']) })

export function queuedExtractions(logs: readonly LogRecord[]): number {
  return logs.filter((record) => record.message === 'reader.extraction_queued').length
}

export function cancelledExtractions(logs: readonly LogRecord[]): number {
  return logs.filter((record) => record.message === 'reader.extraction_cancelled').length
}

async function waitForValue(state: Int32Array, expected: number): Promise<void> {
  for (;;) {
    const current = Atomics.load(state, 0)
    if (current === expected) return
    const waiting = Atomics.waitAsync(state, 0, current)
    if (waiting.async) await waiting.value
  }
}
