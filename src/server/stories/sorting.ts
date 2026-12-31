import { eq, inArray, notInArray } from 'drizzle-orm'
import { UNTITLED_FEED_ITEM_TITLE, type AccountFailure, type SortFailure } from '../../shared/api.js'
import type { JsonValue } from '../../shared/json.js'
import { rhythmOf, type Rhythm } from '../../shared/rhythm.js'
import type { Clock } from '../clock.js'
import { stripCadenceByFeed } from '../digest/cadence-window.js'
import type { Logger } from '../logger.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import {
  developingStories,
  developingStoryItems,
  feedItems,
  stories,
  storyPlacements,
  storyStandouts,
  topics,
} from '../persistence/schema.js'
import type { Retrieval } from '../upstream/retrieval.js'
import {
  arrangementOf,
  sortingAnswerSchema,
  topicKey,
  type ArrangedDeveloping,
  type CurrentTopic,
  type SortingAnswer,
} from './arrangement.js'
import type { ModelAccessService } from './model-access.js'
import { askModel } from './openrouter.js'
import { SORT_PROMPT } from './sort-prompt.js'
import type { SortingState } from './sorting-state.js'
import { readWindow, type WindowEntry } from './window.js'

const ENOUGH_ARRIVALS = 15

const LONGEST_WAIT_MS = 6 * 60 * 60 * 1_000

const MAX_TOKENS = 64_000

const FALLBACK_SUMMARY_CHARACTERS = 180

const TEXT = { type: 'string' }

const INTEGERS = { type: 'array', items: { type: 'integer' } }

const SORTING_JSON_SCHEMA = objectOf({
  overview: TEXT,
  topics: listOf({ id: TEXT, name: TEXT, briefing: TEXT, items: INTEGERS }),
  developing: listOf({ sentence: TEXT, items: INTEGERS }),
  standouts: listOf({ itemId: { type: 'integer' }, note: TEXT }),
})

export type SortAttempt =
  | { readonly kind: 'sorted' | 'nothing-to-sort' | 'withdrawn' }
  | { readonly kind: SortFailure }
  | { readonly kind: 'account-failure'; readonly failure: AccountFailure }

export interface SortingOptions {
  readonly db: DrizzleDatabase
  readonly clock: Clock
  readonly settings: Pick<InstallationSettingsStore, 'effectiveTimezone' | 'storiesPriorities'>
  readonly retrieval: Retrieval
  readonly modelAccess: Pick<ModelAccessService, 'held'>
  readonly state: SortingState
  readonly logger: Logger
}

export class Sorting {
  readonly #db: DrizzleDatabase
  readonly #clock: Clock
  readonly #settings: Pick<InstallationSettingsStore, 'effectiveTimezone' | 'storiesPriorities'>
  readonly #retrieval: Retrieval
  readonly #modelAccess: Pick<ModelAccessService, 'held'>
  readonly #state: SortingState
  readonly #logger: Logger

  constructor(options: SortingOptions) {
    this.#db = options.db
    this.#clock = options.clock
    this.#settings = options.settings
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
    const rhythmByFeedId = this.#rhythmsOf(entries, sentAt)
    const priorities = this.#settings.storiesPriorities()
    this.#state.sortAttempted(sentAt)
    const answer = await askModel(this.#retrieval, {
      key: access.key,
      model: access.model,
      effort: access.sortingEffort,
      system: SORT_PROMPT,
      user: questionAbout(entries, currentTopics, rhythmByFeedId, priorities),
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

  #rhythmsOf(entries: readonly WindowEntry[], now: Date): ReadonlyMap<number, Rhythm> {
    const feedIds = [...new Set(entries.map(({ leader }) => leader.feedId))]
    const cadenceOf = stripCadenceByFeed(this.#db, this.#settings.effectiveTimezone(), now, feedIds)
    return new Map(feedIds.map((feedId) => [feedId, rhythmOf(cadenceOf(feedId))]))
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
      const arrangement = arrangementOf(answer, kept, currentTopics)
      if (arrangement.topics.length === 0 && kept.size > 0) return { kind: 'unusable-answer' }

      tx.delete(stories).run()
      tx.delete(developingStories).run()
      tx.delete(storyStandouts).run()
      const keptTopicIds = arrangement.topics.flatMap(({ currentId }) => currentId ?? [])
      if (keptTopicIds.length > 0) tx.delete(topics).where(notInArray(topics.id, keptTopicIds)).run()
      else tx.delete(topics).run()

      for (const { currentId, name, briefing, feedItemIds } of arrangement.topics) {
        let topicId = currentId
        if (topicId === null) {
          topicId = tx.insert(topics).values({ name, briefing }).returning({ id: topics.id }).get().id
        } else {
          tx.update(topics).set({ briefing }).where(eq(topics.id, topicId)).run()
        }
        for (const group of groupedForTopic(feedItemIds, arrangement.developing)) {
          const story = tx
            .insert(stories)
            .values({ topicId, sentence: group.sentence })
            .returning({ id: stories.id })
            .get()
          tx.insert(storyPlacements)
            .values(group.feedItemIds.map((feedItemId) => ({ feedItemId, storyId: story.id })))
            .run()
        }
      }

      for (const [position, cluster] of arrangement.developing.entries()) {
        const row = tx
          .insert(developingStories)
          .values({ position, sentence: cluster.sentence })
          .returning({ id: developingStories.id })
          .get()
        tx.insert(developingStoryItems)
          .values(cluster.feedItemIds.map((feedItemId) => ({ developingStoryId: row.id, feedItemId })))
          .run()
      }

      if (arrangement.standouts.length > 0) {
        tx.insert(storyStandouts)
          .values(arrangement.standouts.map((pick, position) => ({ ...pick, position })))
          .run()
      }

      this.#state.sorted(sentAt, this.#clock.now(), arrangement.overview, tx)
      this.#logger.info('stories.sorted', {
        entries: entries.length,
        placed: arrangement.topics.reduce((sum, topic) => sum + topic.feedItemIds.length, 0),
        topics: arrangement.topics.length,
        developing: arrangement.developing.length,
        standouts: arrangement.standouts.length,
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

function groupedForTopic(
  feedItemIds: readonly number[],
  developing: readonly ArrangedDeveloping[],
): { readonly sentence: string | null; readonly feedItemIds: readonly number[] }[] {
  const inTopic = new Set(feedItemIds)
  const used = new Set<number>()
  const groups: { readonly sentence: string | null; readonly feedItemIds: readonly number[] }[] = []

  for (const cluster of developing) {
    const members = cluster.feedItemIds.filter((id) => inTopic.has(id) && !used.has(id))
    if (members.length < 2) continue
    for (const id of members) used.add(id)
    groups.push({ sentence: cluster.sentence, feedItemIds: members })
  }
  for (const id of feedItemIds) {
    if (!used.has(id)) groups.push({ sentence: null, feedItemIds: [id] })
  }
  return groups
}

function questionAbout(
  entries: readonly WindowEntry[],
  currentTopics: readonly HeldTopic[],
  rhythmByFeedId: ReadonlyMap<number, Rhythm>,
  priorities: string | null,
): string {
  const sections: string[] = []
  if (priorities !== null) sections.push(`READER PRIORITIES\n${priorities}`)
  const current = currentTopics.map(({ id, name, entries: count }) => `${topicKey(id)} "${name}" (${count} items)`)
  sections.push(`CURRENT TOPICS\n${current.join('\n') || '(none yet)'}`)
  const items = entries.map(({ leader, feedTitle, gist, summary, placement }) => {
    const rhythm = rhythmByFeedId.get(leader.feedId)
    const quiet = rhythm === 'monthly' || rhythm === 'weekly' ? rhythm : undefined
    const note = noteFor(gist, summary)
    return JSON.stringify({
      id: leader.id,
      ...(placement ? { topic: topicKey(placement.topicId) } : {}),
      title: leader.title ?? UNTITLED_FEED_ITEM_TITLE,
      feed: feedTitle,
      ...(quiet === undefined ? {} : { rhythm: quiet }),
      ...(note === null ? {} : { note }),
    })
  })
  sections.push(`ITEMS (${entries.length})\n${items.join('\n')}`)
  return sections.join('\n\n')
}

function noteFor(gist: string | null, summary: string | null): string | null {
  if (gist !== null) return gist
  if (summary === null) return null
  const clean = summary.replace(/\s+/g, ' ').trim()
  if (clean === '' || /^comments$/i.test(clean)) return null
  return clean.length > FALLBACK_SUMMARY_CHARACTERS ? `${clean.slice(0, FALLBACK_SUMMARY_CHARACTERS - 3)}...` : clean
}

function objectOf<Properties extends Readonly<Record<string, JsonValue>>>(properties: Properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}

function listOf<Properties extends Readonly<Record<string, JsonValue>>>(properties: Properties) {
  return { type: 'array', items: objectOf(properties) }
}
