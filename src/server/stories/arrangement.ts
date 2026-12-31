import { z } from 'zod'
import type { BriefingPart } from '../../shared/api.js'

const LONGEST_TOPIC_NAME_CHARACTERS = 80

const LONGEST_OVERVIEW_CHARACTERS = 800

const LONGEST_BRIEFING_CHARACTERS = 1_500

const LONGEST_SENTENCE_CHARACTERS = 300

const LONGEST_NOTE_CHARACTERS = 300

const MOST_DEVELOPING_STORIES = 8

const MOST_STANDOUTS = 8

const CITATION_TOKEN = /\[\[(\d+)(?:\|[^\]]*)?\]\]/g

export const sortingAnswerSchema = z.object({
  overview: z.string(),
  topics: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      briefing: z.string(),
      items: z.array(z.number()),
    }),
  ),
  developing: z.array(z.object({ sentence: z.string(), items: z.array(z.number()) })),
  standouts: z.array(z.object({ itemId: z.number(), note: z.string() })),
})
export type SortingAnswer = z.infer<typeof sortingAnswerSchema>

export interface CurrentTopic {
  readonly id: number
  readonly name: string
}

export interface ArrangedTopic {
  readonly currentId: number | null
  readonly name: string
  readonly briefing: string | null
  readonly feedItemIds: readonly number[]
}

export interface ArrangedDeveloping {
  readonly sentence: string
  readonly feedItemIds: readonly number[]
}

export interface ArrangedStandout {
  readonly feedItemId: number
  readonly note: string
}

export interface Arrangement {
  readonly overview: string | null
  readonly topics: readonly ArrangedTopic[]
  readonly developing: readonly ArrangedDeveloping[]
  readonly standouts: readonly ArrangedStandout[]
}

interface OpenTopic {
  readonly currentId: number | null
  readonly name: string
  briefing: string | null
  readonly feedItemIds: number[]
}

export function topicKey(id: number): string {
  return `t${id}`
}

export function arrangementOf(
  answer: SortingAnswer,
  sentIds: ReadonlySet<number>,
  currentTopics: readonly CurrentTopic[],
): Arrangement {
  const arranged: OpenTopic[] = []
  const byKey = new Map<string, OpenTopic>()
  const byName = new Map<string, OpenTopic>()
  const add = (topic: OpenTopic) => {
    arranged.push(topic)
    byName.set(topic.name.toLowerCase(), topic)
    return topic
  }
  for (const { id, name } of currentTopics) {
    byKey.set(topicKey(id), add({ currentId: id, name, briefing: null, feedItemIds: [] }))
  }

  const placed = new Set<number>()
  for (const { id, name: given, briefing, items } of answer.topics) {
    let topic = byKey.get(id)
    if (!topic) {
      const name = onOneLine(given)
      if (name === '' || name.length > LONGEST_TOPIC_NAME_CHARACTERS) continue
      topic = byName.get(name.toLowerCase()) ?? add({ currentId: null, name, briefing: null, feedItemIds: [] })
      byKey.set(id, topic)
    }
    const added: number[] = []
    for (const itemId of items) {
      if (!Number.isInteger(itemId) || !sentIds.has(itemId) || placed.has(itemId)) continue
      placed.add(itemId)
      topic.feedItemIds.push(itemId)
      added.push(itemId)
    }
    if (topic.briefing === null && added.length > 0) {
      topic.briefing = onOneLine(briefing) || null
    }
  }

  const topics: ArrangedTopic[] = arranged
    .filter(({ feedItemIds }) => feedItemIds.length > 0)
    .map(({ currentId, name, briefing, feedItemIds }) => ({
      currentId,
      name,
      briefing: sanitizedBriefing(briefing, new Set(feedItemIds)),
      feedItemIds,
    }))

  const developing: ArrangedDeveloping[] = []
  const developingItemIds = new Set<number>()
  for (const cluster of answer.developing) {
    if (developing.length >= MOST_DEVELOPING_STORIES) break
    const sentence = boundedLine(cluster.sentence, LONGEST_SENTENCE_CHARACTERS)
    if (sentence === null) continue
    const feedItemIds = [...new Set(cluster.items)].filter((id) => Number.isInteger(id) && sentIds.has(id))
    if (feedItemIds.length < 2) continue
    for (const id of feedItemIds) developingItemIds.add(id)
    developing.push({ sentence, feedItemIds })
  }

  const standouts: ArrangedStandout[] = []
  const chosenStandouts = new Set<number>()
  for (const pick of answer.standouts) {
    if (standouts.length >= MOST_STANDOUTS) break
    if (!Number.isInteger(pick.itemId) || !sentIds.has(pick.itemId)) continue
    if (developingItemIds.has(pick.itemId) || chosenStandouts.has(pick.itemId)) continue
    const note = boundedLine(pick.note, LONGEST_NOTE_CHARACTERS)
    if (note === null) continue
    chosenStandouts.add(pick.itemId)
    standouts.push({ feedItemId: pick.itemId, note })
  }

  return {
    overview: boundedLine(answer.overview, LONGEST_OVERVIEW_CHARACTERS),
    topics,
    developing,
    standouts,
  }
}

export function resolveBriefing(
  briefing: string | null,
  feedTitleByItemId: ReadonlyMap<number, string>,
): BriefingPart[] {
  if (briefing === null) return []
  const parts: BriefingPart[] = []
  const pushText = (raw: string) => {
    const last = parts.at(-1)
    if (last?.kind === 'text') last.text += raw
    else if (raw !== '') parts.push({ kind: 'text', text: raw })
  }

  let cursor = 0
  for (const match of briefing.matchAll(CITATION_TOKEN)) {
    const start = match.index
    const id = Number(match[1])
    const feedTitle = feedTitleByItemId.get(id)
    pushText(briefing.slice(cursor, start))
    if (feedTitle !== undefined) {
      parts.push({ kind: 'citation', feedItemId: id, feedTitle })
    }
    cursor = start + match[0].length
  }
  pushText(briefing.slice(cursor))
  return tidied(parts)
}

function sanitizedBriefing(given: string | null, allowedIds: ReadonlySet<number>): string | null {
  if (given === null) return null
  const normalized = onOneLine(
    given.replace(CITATION_TOKEN, (_match, rawId: string) => {
      const id = Number(rawId)
      return allowedIds.has(id) ? `[[${id}]]` : ''
    }),
  )
  return normalized === '' || normalized.length > LONGEST_BRIEFING_CHARACTERS ? null : normalized
}

function tidied(parts: readonly BriefingPart[]): BriefingPart[] {
  const cleaned: BriefingPart[] = []
  for (const part of parts) {
    if (part.kind === 'citation') {
      cleaned.push(part)
      continue
    }
    const text = part.text.replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ')
    if (text === '') continue
    const last = cleaned.at(-1)
    if (last?.kind === 'text') last.text += text
    else cleaned.push({ kind: 'text', text })
  }
  const first = cleaned[0]
  if (first?.kind === 'text') first.text = first.text.trimStart()
  const last = cleaned.at(-1)
  if (last?.kind === 'text') last.text = last.text.trimEnd()
  return cleaned.filter((part) => part.kind === 'citation' || part.text !== '')
}

function boundedLine(text: string, longest: number): string | null {
  const clean = onOneLine(text)
  return clean === '' || clean.length > longest ? null : clean
}

function onOneLine(text: string): string {
  return text
    .toWellFormed()
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
}
