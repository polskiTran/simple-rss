import { eq, gte, sql } from 'drizzle-orm'
import { readerMarkdownText } from '../markdown/markdown-policy.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { feedItems, subscriptions } from '../persistence/schema.js'

const HOUR_MS = 60 * 60 * 1_000

const WINDOW_MS = 36 * HOUR_MS

const LOOK_BACK_MS = 72 * HOUR_MS

const OPENING_CHARACTERS = 200

const SHORTEST_TELLING_OPENING = 40

const OPENING_MARKDOWN_CHARACTERS = 8_192

export interface EntryFeedItem {
  readonly id: number
  readonly feedId: number
  readonly title: string | null
  readonly link: string | null
  readonly openingMarkdown: string | null
  readonly firstSeenAt: string
  readonly chronologyAt: string
}

export interface Entry {
  readonly leader: EntryFeedItem
  readonly copies: readonly EntryFeedItem[]
}

export function readEntries(db: DrizzleDatabase, now: Date): Entry[] {
  const lookBack = db
    .select({
      id: feedItems.id,
      feedId: feedItems.feedId,
      title: feedItems.title,
      link: feedItems.link,
      openingMarkdown: sql<string | null>`substr(${feedItems.feedContentMarkdown}, 1, ${OPENING_MARKDOWN_CHARACTERS})`,
      firstSeenAt: feedItems.firstSeenAt,
      chronologyAt: feedItems.chronologyAt,
    })
    .from(feedItems)
    .innerJoin(subscriptions, eq(subscriptions.feedId, feedItems.feedId))
    .where(gte(feedItems.chronologyAt, before(now, LOOK_BACK_MS)))
    .all()
  return entriesOf(lookBack, now)
}

export function entriesOf(lookBack: readonly EntryFeedItem[], now: Date): Entry[] {
  const seenFirst = lookBack.toSorted(bySighting)
  const marks = copyMarks(seenFirst)
  const sharing = new Map<string, EntryFeedItem[]>()
  for (const item of seenFirst) {
    for (const mark of marks.get(item) ?? []) sharing.set(mark, [...(sharing.get(mark) ?? []), item])
  }

  const windowOpens = before(now, WINDOW_MS)
  const placed = new Set<EntryFeedItem>()
  const entries: Entry[] = []
  for (const leader of seenFirst) {
    if (placed.has(leader)) continue
    placed.add(leader)
    const members = [leader]
    for (const member of members) {
      for (const copy of (marks.get(member) ?? []).flatMap((mark) => sharing.get(mark) ?? [])) {
        if (placed.has(copy)) continue
        placed.add(copy)
        members.push(copy)
      }
    }
    if (members.some(({ chronologyAt }) => chronologyAt >= windowOpens)) {
      entries.push({ leader, copies: members.slice(1).sort(bySighting) })
    }
  }
  return entries.sort((a, b) => newestFirst(a.leader, b.leader))
}

function copyMarks(items: readonly EntryFeedItem[]): ReadonlyMap<EntryFeedItem, readonly string[]> {
  const shared = linksOfSeveralPosts(items)
  const titled = Map.groupBy(items, ({ title }) => title)
  return new Map(
    items.map((item) => {
      const marks: string[] = []
      if (item.link !== null && !shared.has(item.link)) marks.push(`link ${item.link}`)
      if (item.title !== null && (titled.get(item.title)?.length ?? 0) > 1) {
        const opening = readerMarkdownText(item.openingMarkdown ?? '').slice(0, OPENING_CHARACTERS)
        if (opening.length >= SHORTEST_TELLING_OPENING) marks.push(`opening ${item.title}\n${opening}`)
      }
      return [item, marks]
    }),
  )
}

function linksOfSeveralPosts(items: readonly EntryFeedItem[]): ReadonlySet<string> {
  const shared = new Set<string>()
  const titleByUse = new Map<string, string | number>()
  for (const { id, feedId, link, title } of items) {
    if (link === null) continue
    const use = `${feedId} ${link}`
    const name = title ?? id
    const known = titleByUse.get(use)
    if (known === undefined) titleByUse.set(use, name)
    else if (known !== name) shared.add(link)
  }
  return shared
}

function before(now: Date, milliseconds: number): string {
  return new Date(now.getTime() - milliseconds).toISOString()
}

function bySighting(a: EntryFeedItem, b: EntryFeedItem): number {
  return compare(a.firstSeenAt, b.firstSeenAt) || a.id - b.id
}

function newestFirst(a: EntryFeedItem, b: EntryFeedItem): number {
  return compare(b.chronologyAt, a.chronologyAt) || b.id - a.id
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
