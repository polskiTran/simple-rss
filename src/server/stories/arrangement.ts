import { z } from 'zod'

const LONGEST_TOPIC_NAME_CHARACTERS = 80

const LONGEST_SENTENCE_CHARACTERS = 300

const FEWEST_PUBLISHERS_FOR_A_SENTENCE = 2

export const sortingAnswerSchema = z.object({
  topics: z.array(z.object({ id: z.string(), name: z.string() })),
  stories: z.array(z.object({ topic: z.string(), items: z.array(z.number()), sentence: z.string() })),
})
export type SortingAnswer = z.infer<typeof sortingAnswerSchema>

export interface CurrentTopic {
  readonly id: number
  readonly name: string
}

export interface ArrangedStory {
  readonly feedItemIds: readonly number[]
  readonly sentence: string | null
}

export interface ArrangedTopic {
  readonly currentId: number | null
  readonly name: string
  readonly stories: readonly ArrangedStory[]
}

interface OpenTopic extends ArrangedTopic {
  readonly stories: ArrangedStory[]
}

export type PublisherByFeedItemId = ReadonlyMap<number, string>

export function topicKey(id: number): string {
  return `t${id}`
}

export function arrangementOf(
  answer: SortingAnswer,
  publisherOf: PublisherByFeedItemId,
  currentTopics: readonly CurrentTopic[],
): ArrangedTopic[] {
  const arranged: OpenTopic[] = []
  const byKey = new Map<string, OpenTopic>()
  const byName = new Map<string, OpenTopic>()
  const add = (topic: OpenTopic) => {
    arranged.push(topic)
    byName.set(topic.name.toLowerCase(), topic)
    return topic
  }
  for (const { id, name } of currentTopics) byKey.set(topicKey(id), add({ currentId: id, name, stories: [] }))

  for (const { id, name: given } of answer.topics) {
    if (byKey.has(id)) continue
    const name = onOneLine(given)
    if (name === '' || name.length > LONGEST_TOPIC_NAME_CHARACTERS) continue
    byKey.set(id, byName.get(name.toLowerCase()) ?? add({ currentId: null, name, stories: [] }))
  }

  const placed = new Set<number>()
  for (const { topic: key, items, sentence } of answer.stories) {
    const topic = byKey.get(key)
    if (!topic) continue
    const feedItemIds = [...new Set(items)].filter((id) => publisherOf.has(id) && !placed.has(id))
    if (feedItemIds.length === 0) continue
    for (const id of feedItemIds) placed.add(id)
    const publishers = new Set(feedItemIds.map((id) => publisherOf.get(id)))
    topic.stories.push({ feedItemIds, sentence: sentenceFor(publishers.size, sentence) })
  }
  return arranged.filter(({ stories }) => stories.length > 0)
}

function sentenceFor(publishers: number, given: string): string | null {
  const sentence = onOneLine(given)
  return publishers >= FEWEST_PUBLISHERS_FOR_A_SENTENCE &&
    sentence !== '' &&
    sentence.length <= LONGEST_SENTENCE_CHARACTERS
    ? sentence
    : null
}

function onOneLine(text: string): string {
  return text
    .toWellFormed()
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
}
