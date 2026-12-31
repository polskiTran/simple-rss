import { eq, inArray } from 'drizzle-orm'
import type { DrizzleDatabase } from '../persistence/database.js'
import {
  effectiveFeedTitle,
  feedItems,
  feeds,
  gists,
  stories,
  storyPlacements,
  subscriptions,
  topics,
} from '../persistence/schema.js'
import { readEntries, type Entry } from './entries.js'

export interface Placement {
  readonly storyId: number
  readonly sentence: string | null
  readonly topicId: number
  readonly topicName: string
  readonly topicBriefing: string | null
}

export interface WindowEntry extends Entry {
  readonly feedTitle: string
  readonly publisher: string
  readonly summary: string | null
  readonly gist: string | null
  readonly placement: Placement | null
}

export function readWindow(db: DrizzleDatabase, now: Date): WindowEntry[] {
  const entries = readEntries(db, now)
  const leaders = entries.map(({ leader }) => leader.id)
  if (leaders.length === 0) return []
  const describedById = new Map(
    db
      .select({
        id: feedItems.id,
        feedTitle: effectiveFeedTitle,
        publisher: feeds.domain,
        summary: feedItems.summary,
        gist: gists.text,
      })
      .from(feedItems)
      .innerJoin(feeds, eq(feeds.id, feedItems.feedId))
      .leftJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
      .leftJoin(gists, eq(gists.feedItemId, feedItems.id))
      .where(inArray(feedItems.id, leaders))
      .all()
      .map(({ id, ...described }) => [id, described]),
  )
  const placements = new Map(
    db
      .select({
        id: storyPlacements.feedItemId,
        storyId: stories.id,
        sentence: stories.sentence,
        topicId: topics.id,
        topicName: topics.name,
        topicBriefing: topics.briefing,
      })
      .from(storyPlacements)
      .innerJoin(stories, eq(stories.id, storyPlacements.storyId))
      .innerJoin(topics, eq(topics.id, stories.topicId))
      .where(inArray(storyPlacements.feedItemId, leaders))
      .all()
      .map(({ id, ...placement }) => [id, placement]),
  )
  return entries.flatMap((entry) => {
    const described = describedById.get(entry.leader.id)
    return described ? [{ ...entry, ...described, placement: placements.get(entry.leader.id) ?? null }] : []
  })
}
