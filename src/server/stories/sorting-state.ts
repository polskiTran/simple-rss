import { eq, isNotNull } from 'drizzle-orm'
import type { AccountFailure, SortFailure, StoriesFailure } from '../../shared/api.js'
import type { DatabaseTransaction, DrizzleDatabase } from '../persistence/database.js'
import { storySorting } from '../persistence/schema.js'

const SINGLETON_ID = 1

const HOUR_MS = 60 * 60 * 1_000

const BETWEEN_ATTEMPTS_MS = HOUR_MS

const AFTER_UNUSABLE_ANSWER_MS = 6 * HOUR_MS

const ACCOUNT_WAIT_MS = HOUR_MS

const PAUSED_AFTER_MS = 7 * 24 * HOUR_MS

type Columns = Omit<typeof storySorting.$inferSelect, 'id'>

const NEVER: Columns = {
  openedAt: null,
  sentAt: null,
  arrangedAt: null,
  heldUntil: null,
  sortFailure: null,
  accountFailure: null,
  accountHeldUntil: null,
  overview: null,
}

export class SortingState {
  readonly #db: DrizzleDatabase

  constructor(db: DrizzleDatabase) {
    this.#db = db
  }

  read(): Columns {
    return this.#db.select().from(storySorting).where(eq(storySorting.id, SINGLETON_ID)).get() ?? NEVER
  }

  isPaused(now: Date): boolean {
    const { openedAt } = this.read()
    return openedAt === null || after(openedAt, PAUSED_AFTER_MS) <= now.toISOString()
  }

  accountWait(now: Date): AccountFailure | null {
    const { accountFailure, accountHeldUntil } = this.read()
    return accountHeldUntil !== null && now.toISOString() < accountHeldUntil ? accountFailure : null
  }

  failure(now: Date): { readonly reason: StoriesFailure['reason']; readonly retryAfter: Date | null } | null {
    const { accountFailure, accountHeldUntil, sortFailure, heldUntil } = this.read()
    const reason = accountFailure ?? sortFailure
    if (reason === null) return null
    const until = accountFailure === null ? heldUntil : accountHeldUntil
    return { reason, retryAfter: until !== null && now.toISOString() < until ? new Date(until) : null }
  }

  opened(now: Date): void {
    this.#write({ openedAt: now.toISOString() })
  }

  modelAccessSaved(now: Date): void {
    const { sentAt } = this.read()
    this.#write({
      openedAt: now.toISOString(),
      heldUntil: sentAt === null ? null : after(sentAt, BETWEEN_ATTEMPTS_MS),
      sortFailure: null,
      accountFailure: null,
      accountHeldUntil: null,
    })
  }

  accountFailed(accountFailure: AccountFailure, now: Date): void {
    this.#write({ accountFailure, accountHeldUntil: after(now, ACCOUNT_WAIT_MS) })
  }

  openRouterAnswered(): void {
    this.#db
      .update(storySorting)
      .set({ accountFailure: null, accountHeldUntil: null })
      .where(isNotNull(storySorting.accountFailure))
      .run()
  }

  sortAttempted(sentAt: Date): void {
    this.#write({ heldUntil: after(sentAt, BETWEEN_ATTEMPTS_MS) })
  }

  sortFailed(sortFailure: SortFailure, sentAt: Date): void {
    const wait = sortFailure === 'unusable-answer' ? AFTER_UNUSABLE_ANSWER_MS : BETWEEN_ATTEMPTS_MS
    this.#write({ sortFailure, heldUntil: after(sentAt, wait) })
  }

  sorted(sentAt: Date, arrangedAt: Date, overview: string | null, tx: DatabaseTransaction): void {
    this.#write(
      {
        sentAt: sentAt.toISOString(),
        arrangedAt: arrangedAt.toISOString(),
        heldUntil: after(sentAt, BETWEEN_ATTEMPTS_MS),
        sortFailure: null,
        overview,
      },
      tx,
    )
  }

  #write(columns: Partial<Columns>, db: DrizzleDatabase | DatabaseTransaction = this.#db): void {
    db.insert(storySorting)
      .values({ id: SINGLETON_ID, ...columns })
      .onConflictDoUpdate({ target: storySorting.id, set: columns })
      .run()
  }
}

function after(instant: Date | string, milliseconds: number): string {
  return new Date(new Date(instant).getTime() + milliseconds).toISOString()
}
