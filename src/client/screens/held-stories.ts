import type { Stories, StoryEntry } from '../../shared/api.js'
import { withSaved } from '../ui/index.js'

export interface HeldStories {
  readonly visit: number
  readonly stories: Stories
}

export function entriesOf(stories: Stories): StoryEntry[] {
  if (stories.kind === 'unconfigured') return []
  return [
    ...stories.notYetSorted,
    ...stories.topics.flatMap((topic) => topic.stories.flatMap((story) => story.entries)),
  ]
}

export function withEntrySaved(held: HeldStories, feedItemId: number, saved: boolean): HeldStories {
  const { stories } = held
  if (stories.kind === 'unconfigured') return held
  return {
    ...held,
    stories: {
      ...stories,
      notYetSorted: withSaved(stories.notYetSorted, feedItemId, saved),
      topics: stories.topics.map((topic) => ({
        ...topic,
        stories: topic.stories.map((story) => ({ ...story, entries: withSaved(story.entries, feedItemId, saved) })),
      })),
    },
  }
}
