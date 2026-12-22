import type { Clock } from '../clock.js'
import type { Logger } from '../logger.js'
import { elapsedMs } from '../monotonic.js'
import type { GistAttempt, Gists } from './gists.js'
import type { ModelAccessService } from './model-access.js'
import type { AccountFailure } from './openrouter.js'

const WAKE_INTERVAL_MS = 60_000

const CONCURRENCY = 2

const ACCOUNT_WAIT_MS = 60 * 60 * 1_000

export interface StoriesLoopLimits {
  readonly nudges?: boolean
}

export interface StoriesLoopOptions extends StoriesLoopLimits {
  readonly gists: Pick<Gists, 'dueFeedItemIds' | 'attempt'>
  readonly modelAccess: Pick<ModelAccessService, 'held'>
  readonly clock: Clock
  readonly logger: Logger
}

export class StoriesLoop {
  readonly #gists: Pick<Gists, 'dueFeedItemIds' | 'attempt'>
  readonly #modelAccess: Pick<ModelAccessService, 'held'>
  readonly #clock: Clock
  readonly #logger: Logger
  readonly #nudges: boolean
  #timer: NodeJS.Timeout | undefined
  #current: Promise<void> | undefined
  #pass = new AbortController()
  #accountWait: { readonly failure: AccountFailure; readonly until: number } | undefined
  #saves = 0
  #nudged = false
  #stopped = false

  constructor(options: StoriesLoopOptions) {
    this.#gists = options.gists
    this.#modelAccess = options.modelAccess
    this.#clock = options.clock
    this.#logger = options.logger.child({ component: 'stories' })
    this.#nudges = options.nudges ?? true
  }

  start(): void {
    if (this.#timer || this.#stopped) return
    this.#timer = setInterval(() => void this.tick(), WAKE_INTERVAL_MS)
    this.#timer.unref()
  }

  stop(): Promise<void> {
    this.#stopped = true
    if (this.#timer) clearInterval(this.#timer)
    this.#timer = undefined
    this.#pass.abort()
    return this.#current ?? Promise.resolve()
  }

  modelAccessSaved(): void {
    this.#saves += 1
    this.#accountWait = undefined
    if (!this.#nudges) return
    this.#nudged = true
    void this.tick()
  }

  tick(): Promise<void> {
    if (this.#stopped) return Promise.resolve()
    this.#current ??= this.#run().finally(() => {
      this.#current = undefined
    })
    return this.#current
  }

  async #run(): Promise<void> {
    do {
      this.#nudged = false
      try {
        await this.#writeGists()
      } catch (error) {
        this.#logger.error('stories.pass_failed', { error })
      }
    } while (this.#nudged && !this.#stopped)
  }

  async #writeGists(): Promise<void> {
    if (!this.#modelAccess.held()) return
    if (this.#accountWait && this.#clock.now().getTime() < this.#accountWait.until) {
      this.#logger.debug('stories.pass_waiting', { failure: this.#accountWait.failure })
      return
    }
    this.#accountWait = undefined

    const due = this.#gists.dueFeedItemIds()
    if (due.length === 0) return

    const startedAt = performance.now()
    this.#pass = new AbortController()
    const { signal } = this.#pass
    const counts = { written: 0, none: 0, failed: 0, unrecorded: 0 }
    let cursor = 0
    const worker = async (): Promise<void> => {
      while (!signal.aborted && this.#modelAccess.held()) {
        const feedItemId = due[cursor]
        cursor += 1
        if (feedItemId === undefined) return
        counts[await this.#attempt(feedItemId, signal)] += 1
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))
    this.#logger.info('stories.gists_attempted', { due: due.length, ...counts, durationMs: elapsedMs(startedAt) })
  }

  async #attempt(feedItemId: number, signal: AbortSignal): Promise<Exclude<GistAttempt['kind'], 'account-failure'>> {
    const saves = this.#saves
    try {
      const attempt = await this.#gists.attempt(feedItemId, signal)
      if (attempt.kind !== 'account-failure') return attempt.kind
      if (saves === this.#saves) this.#waitForAccount(attempt.failure)
    } catch (error) {
      this.#logger.error('stories.gist_failed', { feedItemId, error })
    }
    return 'unrecorded'
  }

  #waitForAccount(failure: AccountFailure): void {
    this.#accountWait = { failure, until: this.#clock.now().getTime() + ACCOUNT_WAIT_MS }
    this.#logger.warn('stories.account_failed', { failure })
    this.#pass.abort()
  }
}
