import type { AccountFailure } from '../../shared/api.js'
import type { Clock } from '../clock.js'
import type { Logger } from '../logger.js'
import { elapsedMs } from '../monotonic.js'
import { RETRIEVAL_PROFILES } from '../upstream/retrieval.js'
import type { GistAttempt, Gists } from './gists.js'
import type { ModelAccessService } from './model-access.js'
import type { SortAttempt, Sorting } from './sorting.js'
import type { SortingState } from './sorting-state.js'

const WAKE_INTERVAL_MS = 60_000

export interface StoriesLoopLimits {
  readonly nudges?: boolean
}

export interface StoriesLoopOptions extends StoriesLoopLimits {
  readonly gists: Pick<Gists, 'dueFeedItemIds' | 'attempt'>
  readonly sorting: Pick<Sorting, 'isDue' | 'attempt'>
  readonly state: SortingState
  readonly modelAccess: Pick<ModelAccessService, 'held'>
  readonly clock: Clock
  readonly logger: Logger
}

export class StoriesLoop {
  readonly #gists: Pick<Gists, 'dueFeedItemIds' | 'attempt'>
  readonly #sorting: Pick<Sorting, 'isDue' | 'attempt'>
  readonly #state: SortingState
  readonly #modelAccess: Pick<ModelAccessService, 'held'>
  readonly #clock: Clock
  readonly #logger: Logger
  readonly #nudges: boolean
  #timer: NodeJS.Timeout | undefined
  #current: Promise<void> | undefined
  #pass = new AbortController()
  #saves = 0
  #nudged = false
  #stopped = false

  constructor(options: StoriesLoopOptions) {
    this.#gists = options.gists
    this.#sorting = options.sorting
    this.#state = options.state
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
    this.#state.modelAccessSaved(this.#clock.now())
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
        await this.#writeGistsThenSort('when-due')
      } catch (error) {
        this.#logger.error('stories.pass_failed', { error })
      }
    } while (this.#nudged && !this.#stopped)
  }

  sortNow(): Promise<SortAttempt['kind']> {
    return this.#writeGistsThenSort('now')
  }

  async #writeGistsThenSort(sorts: 'when-due' | 'now'): Promise<SortAttempt['kind']> {
    if (!this.#modelAccess.held()) return 'withdrawn'
    const now = this.#clock.now()
    if (this.#state.isPaused(now)) {
      this.#logger.debug('stories.pass_paused')
      return 'withdrawn'
    }
    const failure = this.#state.accountWait(now)
    if (failure) {
      this.#logger.debug('stories.pass_waiting', { failure })
      return 'account-failure'
    }

    this.#pass = new AbortController()
    const { signal } = this.#pass
    await this.#writeGists(signal)
    if (signal.aborted) return this.#stopped ? 'withdrawn' : 'account-failure'
    if (sorts === 'when-due' && !this.#sorting.isDue(this.#clock.now())) return 'nothing-to-sort'
    return this.#sort(signal)
  }

  async #writeGists(signal: AbortSignal): Promise<void> {
    const due = this.#gists.dueFeedItemIds()
    if (due.length === 0) return

    const startedAt = performance.now()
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
    await Promise.all(Array.from({ length: RETRIEVAL_PROFILES.model.capacity.maxConcurrent }, worker))
    this.#logger.info('stories.gists_attempted', { due: due.length, ...counts, durationMs: elapsedMs(startedAt) })
  }

  async #sort(signal: AbortSignal): Promise<SortAttempt['kind']> {
    const saves = this.#saves
    const startedAt = performance.now()
    const sentAt = this.#clock.now()
    const attempt = await this.#sorting.attempt(sentAt, signal)
    this.#logger.info('stories.sort_attempted', { outcome: attempt.kind, durationMs: elapsedMs(startedAt) })

    const answered = attempt.kind === 'sorted' || attempt.kind === 'unusable-answer'
    if (answered) this.#state.openRouterAnswered()
    if (saves !== this.#saves) return attempt.kind
    if (attempt.kind === 'account-failure') this.#waitForAccount(attempt.failure)
    if (attempt.kind === 'no-answer' || attempt.kind === 'unusable-answer') {
      this.#state.sortFailed(attempt.kind, sentAt)
    }
    return attempt.kind
  }

  async #attempt(feedItemId: number, signal: AbortSignal): Promise<Exclude<GistAttempt['kind'], 'account-failure'>> {
    const saves = this.#saves
    try {
      const attempt = await this.#gists.attempt(feedItemId, signal)
      if (attempt.kind !== 'account-failure') {
        if (attempt.answered && !signal.aborted) this.#state.openRouterAnswered()
        return attempt.kind
      }
      if (saves === this.#saves) this.#waitForAccount(attempt.failure)
    } catch (error) {
      this.#logger.error('stories.gist_failed', { feedItemId, error })
    }
    return 'unrecorded'
  }

  #waitForAccount(failure: AccountFailure): void {
    this.#state.accountFailed(failure, this.#clock.now())
    this.#logger.warn('stories.account_failed', { failure })
    this.#pass.abort()
  }
}
