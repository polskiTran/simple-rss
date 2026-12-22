import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AccountFailure } from '../../shared/api.js'
import type { Clock } from '../clock.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { feedItems, feeds, gists, subscriptions } from '../persistence/schema.js'
import type { Retrieval } from '../upstream/retrieval.js'
import { readEntries } from './entries.js'
import type { GistMaterials, MaterialSource } from './gist-material.js'
import { GIST_PROMPT } from './gist-prompt.js'
import type { ModelAccessService } from './model-access.js'
import { askModel, type ModelAnswer } from './openrouter.js'

const RETRY_AFTER_MS = 60 * 60 * 1_000

const LONGEST_GIST_CHARACTERS = 300

const MAX_TOKENS = 1_000

const SOURCE_LABELS = {
  'feed-content': "the Feed's own content",
  summary: "the Feed's summary",
  'original-webpage': 'the linked webpage, extracted',
} satisfies Record<MaterialSource, string>

const GIST_JSON_SCHEMA = {
  type: 'object',
  properties: { gist: { type: 'string', description: 'The Gist, or an empty string when there is none.' } },
  required: ['gist'],
  additionalProperties: false,
}

const gistAnswerSchema = z.object({ gist: z.string() }).strict()

type GistRecord = { readonly outcome: 'written'; readonly text: string } | { readonly outcome: 'none' | 'failed' }

export type GistAttempt =
  | { readonly kind: GistRecord['outcome'] | 'unrecorded'; readonly answered: boolean }
  | { readonly kind: 'account-failure'; readonly failure: AccountFailure }

const UNRECORDED = { kind: 'unrecorded', answered: false } as const satisfies GistAttempt

export interface GistsOptions {
  readonly db: DrizzleDatabase
  readonly clock: Clock
  readonly retrieval: Retrieval
  readonly modelAccess: Pick<ModelAccessService, 'held'>
  readonly materials: GistMaterials
}

export class Gists {
  readonly #db: DrizzleDatabase
  readonly #clock: Clock
  readonly #retrieval: Retrieval
  readonly #modelAccess: Pick<ModelAccessService, 'held'>
  readonly #materials: GistMaterials

  constructor(options: GistsOptions) {
    this.#db = options.db
    this.#clock = options.clock
    this.#retrieval = options.retrieval
    this.#modelAccess = options.modelAccess
    this.#materials = options.materials
  }

  dueFeedItemIds(): number[] {
    const now = this.#clock.now()
    const leaders = readEntries(this.#db, now).map(({ leader }) => leader.id)
    const retryBefore = new Date(now.getTime() - RETRY_AFTER_MS).toISOString()
    const settled = new Set(
      this.#db
        .select()
        .from(gists)
        .where(inArray(gists.feedItemId, leaders))
        .all()
        .filter(({ outcome, attemptedAt }) => outcome !== 'failed' || attemptedAt > retryBefore)
        .map(({ feedItemId }) => feedItemId),
    )
    return leaders.filter((id) => !settled.has(id))
  }

  async attempt(feedItemId: number, signal: AbortSignal): Promise<GistAttempt> {
    const item = this.#subscribedFeedItem(feedItemId)
    if (!item) return UNRECORDED

    const attemptedAt = this.#clock.now()
    const title = item.title ?? ''
    const material = await this.#materials.for({ ...item, title }, signal)
    if (material.kind === 'withdrawn') return UNRECORDED
    if (material.kind === 'none') {
      return { kind: this.#record(feedItemId, attemptedAt, { outcome: 'none' }), answered: false }
    }

    const access = this.#modelAccess.held()
    if (!access) return UNRECORDED
    const answer = await askModel(this.#retrieval, {
      key: access.key,
      model: access.model,
      effort: access.gistEffort,
      system: GIST_PROMPT,
      user: `Title: ${title}\nFeed: ${item.feedTitle}\nMaterial (${SOURCE_LABELS[material.source]}):\n${material.text}`,
      maxTokens: MAX_TOKENS,
      serviceTier: 'flex',
      answerName: 'gist',
      answerJsonSchema: GIST_JSON_SCHEMA,
      answerSchema: gistAnswerSchema,
      signal,
    })
    if (answer.kind === 'withdrawn') return UNRECORDED
    if (answer.kind === 'account-failure') return answer
    return {
      kind: this.#record(feedItemId, attemptedAt, recordOf(answer)),
      answered: answer.kind !== 'no-answer',
    }
  }

  #subscribedFeedItem(feedItemId: number) {
    return this.#db
      .select({
        title: feedItems.title,
        link: feedItems.link,
        summary: feedItems.summary,
        feedContentMarkdown: feedItems.feedContentMarkdown,
        feedTitle: feeds.title,
      })
      .from(feedItems)
      .innerJoin(feeds, eq(feeds.id, feedItems.feedId))
      .innerJoin(subscriptions, eq(subscriptions.feedId, feedItems.feedId))
      .where(eq(feedItems.id, feedItemId))
      .get()
  }

  #record(feedItemId: number, attemptedAt: Date, record: GistRecord): GistRecord['outcome'] | 'unrecorded' {
    const columns = {
      outcome: record.outcome,
      text: record.outcome === 'written' ? record.text : null,
      attemptedAt: attemptedAt.toISOString(),
    }
    return this.#db.transaction((tx) => {
      const kept = tx.select({ id: feedItems.id }).from(feedItems).where(eq(feedItems.id, feedItemId)).get()
      if (!kept) return 'unrecorded'
      tx.insert(gists)
        .values({ feedItemId, ...columns })
        .onConflictDoUpdate({ target: gists.feedItemId, set: columns })
        .run()
      return record.outcome
    })
  }
}

function recordOf(
  answer: Extract<ModelAnswer<{ gist: string }>, { kind: 'answered' | 'unusable' | 'no-answer' }>,
): GistRecord {
  if (answer.kind === 'no-answer') return { outcome: 'failed' }
  if (answer.kind === 'unusable') return { outcome: 'none' }
  const text = answer.value.gist.trim()
  return text === '' || text.length > LONGEST_GIST_CHARACTERS ? { outcome: 'none' } : { outcome: 'written', text }
}
