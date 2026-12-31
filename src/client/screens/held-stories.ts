import type { Stories, StoryEntry } from '../../shared/api.js'
import type { Rhythm } from '../../shared/rhythm.js'
import { storedChoice } from '../stored-choice.js'
import { withSaved } from '../ui/index.js'

export const STORIES_VIEW = storedChoice('stories-view', ['front-page', 'topics'])
export type StoriesView = (typeof STORIES_VIEW.options)[number]

const FOLD_THRESHOLD = 5

export interface HeldStories {
  readonly visit: number
  readonly stories: Stories
}

export interface AlsoPartition {
  readonly all: readonly StoryEntry[]
  readonly direct: readonly StoryEntry[]
  readonly folded: readonly {
    readonly feedId: number
    readonly feedTitle: string
    readonly entries: readonly StoryEntry[]
  }[]
}

export function entriesOf(stories: Stories): StoryEntry[] {
  if (stories.kind === 'unconfigured') return []
  return [
    ...stories.notYetSorted,
    ...stories.topics.flatMap((topic) => topic.stories.flatMap((story) => story.entries)),
  ]
}

export function partitionAlsoInFeeds(
  stories: Extract<Stories, { kind: 'arranged' }>,
  rhythmOf: (feedId: number) => Rhythm,
): AlsoPartition {
  const placed = new Set<number>([
    ...stories.developing.flatMap((cluster) => cluster.entries.map((entry) => entry.feedItemId)),
    ...stories.standouts.map((pick) => pick.entry.feedItemId),
  ])
  const seen = new Set<number>()
  const all: StoryEntry[] = []
  for (const topic of stories.topics) {
    for (const story of topic.stories) {
      for (const entry of story.entries) {
        if (placed.has(entry.feedItemId) || seen.has(entry.feedItemId)) continue
        seen.add(entry.feedItemId)
        all.push(entry)
      }
    }
  }
  all.sort((left, right) => right.firstSeenAt.localeCompare(left.firstSeenAt))

  const counts = new Map<number, number>()
  for (const entry of all) counts.set(entry.feedId, (counts.get(entry.feedId) ?? 0) + 1)

  const direct: StoryEntry[] = []
  const byFeed = new Map<number, StoryEntry[]>()
  for (const entry of all) {
    const fold = rhythmOf(entry.feedId) === 'firehose' || (counts.get(entry.feedId) ?? 0) >= FOLD_THRESHOLD
    if (!fold) {
      direct.push(entry)
      continue
    }
    const group = byFeed.get(entry.feedId)
    if (group) group.push(entry)
    else byFeed.set(entry.feedId, [entry])
  }

  const folded = [...byFeed.entries()]
    .map(([feedId, entries]) => ({
      feedId,
      feedTitle: entries[0]?.feedTitle ?? '',
      entries,
    }))
    .sort((left, right) => right.entries.length - left.entries.length)

  return { all, direct, folded }
}

export function entriesInView(stories: Stories, view: StoriesView, rhythmOf: (feedId: number) => Rhythm): StoryEntry[] {
  if (stories.kind === 'unconfigured') return []
  if (view === 'topics') return entriesOf(stories)
  const seen = new Set<number>()
  const push = (list: StoryEntry[], entry: StoryEntry) => {
    if (seen.has(entry.feedItemId)) return
    seen.add(entry.feedItemId)
    list.push(entry)
  }
  const ordered: StoryEntry[] = []
  for (const entry of stories.notYetSorted) push(ordered, entry)
  for (const cluster of stories.developing) {
    for (const entry of cluster.entries) push(ordered, entry)
  }
  for (const pick of stories.standouts) push(ordered, pick.entry)
  const also = partitionAlsoInFeeds(stories, rhythmOf)
  for (const entry of also.direct) push(ordered, entry)
  for (const group of also.folded) {
    for (const entry of group.entries) push(ordered, entry)
  }
  return ordered
}

export function withEntrySaved(held: HeldStories, feedItemId: number, saved: boolean): HeldStories {
  const { stories } = held
  if (stories.kind === 'unconfigured') return held
  return {
    ...held,
    stories: {
      ...stories,
      developing: stories.developing.map((cluster) => ({
        ...cluster,
        entries: withSaved(cluster.entries, feedItemId, saved),
      })),
      standouts: stories.standouts.map((pick) => ({
        ...pick,
        entry: pick.entry.feedItemId === feedItemId ? { ...pick.entry, saved } : pick.entry,
      })),
      notYetSorted: withSaved(stories.notYetSorted, feedItemId, saved),
      topics: stories.topics.map((topic) => ({
        ...topic,
        stories: topic.stories.map((story) => ({ ...story, entries: withSaved(story.entries, feedItemId, saved) })),
      })),
    },
  }
}
