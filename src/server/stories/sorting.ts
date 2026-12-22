import { inArray, notInArray } from 'drizzle-orm'
import { UNTITLED_FEED_ITEM_TITLE, type AccountFailure, type SortFailure } from '../../shared/api.js'
import type { JsonValue } from '../../shared/json.js'
import type { Clock } from '../clock.js'
import type { Logger } from '../logger.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { feedItems, stories, storyPlacements, topics } from '../persistence/schema.js'
import type { Retrieval } from '../upstream/retrieval.js'
import { arrangementOf, sortingAnswerSchema, topicKey, type CurrentTopic, type SortingAnswer } from './arrangement.js'
import type { ModelAccessService } from './model-access.js'
import { askModel } from './openrouter.js'
import { SORT_PROMPT } from './sort-prompt.js'
import type { SortingState } from './sorting-state.js'
import { readWindow, type WindowEntry } from './window.js'

const ENOUGH_ARRIVALS = 15

const LONGEST_WAIT_MS = 6 * 60 * 60 * 1_000

const MAX_TOKENS = 16_000

const TEXT = { type: 'string' }

const SORTING_JSON_SCHEMA = objectOf({
  topics: listOf({ id: TEXT, name: TEXT }),
  stories: listOf({ topic: TEXT, items: { type: 'array', items: { type: 'integer' } }, sentence: TEXT }),
})

export type SortAttempt =
  | { readonly kind: 'sorted' | 'nothing-to-sort' | 'withdrawn' }
  | { readonly kind: SortFailure }
  | { readonly kind: 'account-failure'; readonly failure: AccountFailure }

export interface SortingOptions {
  readonly db: DrizzleDatabase
  readonly clock: Clock
  readonly retrieval: Retrieval
  readonly modelAccess: Pick<ModelAccessService, 'held'>
  readonly state: SortingState
  readonly logger: Logger
}

export class Sorting {
  readonly #db: DrizzleDatabase
  readonly #clock: Clock
  readonly #retrieval: Retrieval
  readonly #modelAccess: Pick<ModelAccessService, 'held'>
  readonly #state: SortingState
  readonly #logger: Logger

  constructor(options: SortingOptions) {
    this.#db = options.db
    this.#clock = options.clock
    this.#retrieval = options.retrieval
    this.#modelAccess = options.modelAccess
    this.#state = options.state
    this.#logger = options.logger.child({ component: 'stories' })
  }

  isDue(now: Date): boolean {
    const { heldUntil, sentAt } = this.#state.read()
    if (heldUntil !== null && now.toISOString() < heldUntil) return false

    const unsorted = readWindow(this.#db, now).filter(({ placement }) => placement === null)
    if (sentAt === null) return unsorted.length > 0
    if (unsorted.filter(({ leader }) => leader.firstSeenAt > sentAt).length >= ENOUGH_ARRIVALS) return true
    const waitedSince = new Date(now.getTime() - LONGEST_WAIT_MS).toISOString()
    return sentAt <= waitedSince && unsorted.some(({ leader }) => leader.firstSeenAt <= waitedSince)
  }

  async attempt(sentAt: Date, signal: AbortSignal): Promise<SortAttempt> {
    const access = this.#modelAccess.held()
    if (!access) return { kind: 'withdrawn' }
    const entries = readWindow(this.#db, sentAt).reverse()
    if (entries.length === 0) return { kind: 'nothing-to-sort' }

    const currentTopics = topicsHolding(entries)
    this.#state.sortAttempted(sentAt)
    const answer = await askModel(this.#retrieval, {
      key: access.key,
      model: access.model,
      effort: access.sortingEffort,
      system: SORT_PROMPT,
      user: questionAbout(entries, currentTopics),
      maxTokens: MAX_TOKENS,
      answerName: 'sorting',
      answerJsonSchema: SORTING_JSON_SCHEMA,
      answerSchema: sortingAnswerSchema,
      signal,
    })
    if (answer.kind === 'unusable') return { kind: 'unusable-answer' }
    if (answer.kind !== 'answered') return answer
    return this.#replaceArrangement(answer.value, entries, currentTopics, sentAt)
  }

  #replaceArrangement(
    answer: SortingAnswer,
    entries: readonly WindowEntry[],
    currentTopics: readonly CurrentTopic[],
    sentAt: Date,
  ): SortAttempt {
    return this.#db.transaction((tx) => {
      const sent = entries.map(({ leader }) => leader.id)
      const kept = new Set(
        tx
          .select({ id: feedItems.id })
          .from(feedItems)
          .where(inArray(feedItems.id, sent))
          .all()
          .map(({ id }) => id),
      )
      const publisherOf = new Map(
        entries.filter(({ leader }) => kept.has(leader.id)).map(({ leader, publisher }) => [leader.id, publisher]),
      )
      const arrangement = arrangementOf(answer, publisherOf, currentTopics)
      if (arrangement.length === 0 && publisherOf.size > 0) return { kind: 'unusable-answer' }

      tx.delete(stories).run()
      const keptTopicIds = arrangement.flatMap(({ currentId }) => currentId ?? [])
      tx.delete(topics).where(notInArray(topics.id, keptTopicIds)).run()
      for (const { currentId, name, stories: arranged } of arrangement) {
        const topicId = currentId ?? tx.insert(topics).values({ name }).returning({ id: topics.id }).get().id
        for (const { feedItemIds, sentence } of arranged) {
          const story = tx.insert(stories).values({ topicId, sentence }).returning({ id: stories.id }).get()
          tx.insert(storyPlacements)
            .values(feedItemIds.map((feedItemId) => ({ feedItemId, storyId: story.id })))
            .run()
        }
      }
      this.#state.sorted(sentAt, this.#clock.now(), tx)
      this.#logger.info('stories.sorted', {
        entries: entries.length,
        placed: arrangement.flatMap((topic) => topic.stories.flatMap(({ feedItemIds }) => feedItemIds)).length,
        topics: arrangement.length,
        stories: arrangement.flatMap((topic) => topic.stories).length,
      })
      return { kind: 'sorted' }
    })
  }
}

interface HeldTopic extends CurrentTopic {
  readonly entries: number
}

function topicsHolding(entries: readonly WindowEntry[]): HeldTopic[] {
  const held = new Map<number, HeldTopic>()
  for (const { placement } of entries) {
    if (!placement) continue
    const { topicId: id, topicName: name } = placement
    held.set(id, { id, name, entries: (held.get(id)?.entries ?? 0) + 1 })
  }
  return [...held.values()].sort((a, b) => a.id - b.id)
}

function questionAbout(entries: readonly WindowEntry[], currentTopics: readonly HeldTopic[]): string {
  const current = currentTopics.map(({ id, name, entries: count }) => `${topicKey(id)} "${name}" (${count} items)`)
  const items = entries.map(({ leader, publisher, gist, placement }) =>
    JSON.stringify({
      id: leader.id,
      ...(placement ? { topic: topicKey(placement.topicId) } : {}),
      title: leader.title ?? UNTITLED_FEED_ITEM_TITLE,
      publisher,
      ...(gist === null ? {} : { gist }),
    }),
  )
  return `CURRENT TOPICS\n${current.join('\n') || '(none yet)'}\n\nITEMS (${entries.length})\n${items.join('\n')}`
}

function objectOf<Properties extends Readonly<Record<string, JsonValue>>>(properties: Properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}

function listOf<Properties extends Readonly<Record<string, JsonValue>>>(properties: Properties) {
  return { type: 'array', items: objectOf(properties) }
}
