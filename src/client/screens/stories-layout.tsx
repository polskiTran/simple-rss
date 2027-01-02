import { type ReactNode, use, useEffect, useEffectEvent, useMemo, useState } from 'react'
import { z } from 'zod'
import type {
  DateKey,
  DevelopingStory,
  Stories,
  StoriesFailure,
  StoryEntry,
  Topic as TopicOf,
} from '../../shared/api.js'
import type { Rhythm } from '../../shared/rhythm.js'
import { fetchStories } from '../api.js'
import { counted, entryDate, retryWhen, sortedWhen } from '../day-names.js'
import { settingsPath, useKept } from '../routing.js'
import { useStoredChoice } from '../stored-choice.js'
import {
  ActionCell,
  ActionLink,
  AlsoSplit,
  Briefing,
  type CellChoice,
  EntryRow,
  FeedLink,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  ModelText,
  OverviewBand,
  Skeleton,
  StoriesFold,
  StoriesLensBar,
  Story,
  SubscriptionsContext,
  Topic,
  TopicDisclosure,
  TopicList,
  usePhone,
  useRhythmOf,
} from '../ui/index.js'
import { useResource } from '../use-resource.js'
import {
  type AlsoPartition,
  entriesOf,
  type HeldStories,
  partitionAlsoInFeeds,
  STORIES_VIEW,
  type StoriesView,
} from './held-stories.js'
import type { ReaderGlimpse } from './reader-screen.js'

type Arranged = Extract<Stories, { kind: 'arranged' }>

const VIEW_OPTIONS = [
  { value: 'front-page', label: 'Front page' },
  { value: 'topics', label: 'Topics' },
] as const satisfies readonly { readonly value: StoriesView; readonly label: string }[]

const MAX_CLUSTER_VISIBLE = 4

const OPENROUTER_CREDITS = 'https://openrouter.ai/settings/credits'

export interface StoriesActions {
  onHold(held: HeldStories): void
  onOpenItem(feedItemId: number, glimpse: ReaderGlimpse, storiesVisit: number): void
  onOpenFeed(feedId: number): void
  onShowSettings(): void
}

interface StoriesLayoutProps {
  readonly held: HeldStories | undefined
  readonly noFeeds: ReactNode
  readonly actions: StoriesActions
}

interface JumpSection {
  readonly id: string
  readonly name: string
  readonly byModel: boolean
  readonly count: number
}

export function StoriesLayout({
  revision,
  layout,
  held,
  ...props
}: StoriesLayoutProps & { readonly revision: string | undefined; readonly layout: CellChoice }) {
  const { rhythms } = use(SubscriptionsContext)
  const rhythmOf = useRhythmOf()
  const [visit, keepVisit] = useKept('stories', z.number())
  const view = useStoredChoice(STORIES_VIEW)
  const open = held?.visit === visit ? held : undefined
  const also = useMemo(
    () => (open && rhythms && open.stories.kind === 'arranged' ? partitionAlsoInFeeds(open.stories, rhythmOf) : null),
    [open, rhythms, rhythmOf],
  )
  const jumps = useMemo(() => (open && also ? jumpSectionsOf(open.stories, view, also) : []), [open, view, also])
  const jumpLabel = view === 'front-page' ? 'Sections' : 'Topics'

  return (
    <>
      <ActionCell
        name="Digest"
        revision={revision}
        time={
          jumps.length > 0
            ? {
                label: jumpLabel,
                summary: 'Last 36 hours',
                node: <TopicList label={jumpLabel} topics={jumps} />,
              }
            : undefined
        }
        view={[layout]}
      />
      <StoriesPage held={open} keepVisit={keepVisit} view={view} also={also} {...props} />
    </>
  )
}

function StoriesPage({
  held,
  keepVisit,
  view,
  also,
  noFeeds,
  actions,
}: StoriesLayoutProps & {
  readonly view: StoriesView
  readonly also: AlsoPartition | null
  keepVisit(visit: number): void
}) {
  const { list, rhythms } = use(SubscriptionsContext)
  if (!held) {
    return (
      <StoriesLoading
        onLoaded={(stories) => {
          const opened = Math.random()
          actions.onHold({ visit: opened, stories })
          keepVisit(opened)
        }}
      />
    )
  }
  const { stories } = held
  const entries = entriesOf(stories)
  if (entries.length === 0 && list?.length === 0) return <StoriesNotice>{noFeeds}</StoriesNotice>
  if (stories.kind === 'unconfigured') {
    return (
      <StoriesNotice>
        Stories need an OpenRouter key and a model. Add them in <SettingsLink onShow={actions.onShowSettings} />.
      </StoriesNotice>
    )
  }
  if (!rhythms || !also) return <StoriesWaiting />
  const failure = stories.failure ? (
    <SortingFailure failure={stories.failure} today={stories.today} onShowSettings={actions.onShowSettings} />
  ) : null
  if (entries.length === 0) {
    return (
      <StoriesNotice>
        <p>Nothing in the last 36 hours.</p>
        {failure ? <p>{failure}</p> : null}
      </StoriesNotice>
    )
  }
  return (
    <Arrangement
      stories={stories}
      view={view}
      also={also}
      entries={entries}
      failure={failure}
      onOpenItem={(entry) => actions.onOpenItem(entry.feedItemId, { ...entry, today: stories.today }, held.visit)}
      onOpenFeed={actions.onOpenFeed}
    />
  )
}

function StoriesLoading({ onLoaded }: { onLoaded(stories: Stories): void }) {
  const [state, { retry }] = useResource('stories', fetchStories)
  const loaded = useEffectEvent(onLoaded)
  useEffect(() => {
    if (state.kind === 'loaded') loaded(state.value)
  }, [state])
  if (state.kind === 'unavailable' || state.kind === 'unreachable') {
    return (
      <StoriesNotice>
        <LoadFailure subject="Stories" kind={state.kind} onRetry={retry} />
      </StoriesNotice>
    )
  }
  return <StoriesWaiting />
}

function StoriesWaiting() {
  return <Skeleton shape="stories" label="Loading Stories" />
}

function StoriesNotice({ children }: { readonly children: ReactNode }) {
  return (
    <div className="x-lands">
      <h1 className="visually-hidden">Digest</h1>
      <Ledger>
        <LedgerRow label="" mobile="side">
          {children}
        </LedgerRow>
      </Ledger>
    </div>
  )
}

function SettingsLink({ onShow, children = 'Settings' }: { onShow(): void; readonly children?: string }) {
  return (
    <ActionLink href={settingsPath('stories')} onNavigate={onShow}>
      {children}
    </ActionLink>
  )
}

function SortingFailure({
  failure: { reason, retryAfter },
  today,
  onShowSettings,
}: {
  readonly failure: StoriesFailure
  readonly today: DateKey
  onShowSettings(): void
}) {
  switch (reason) {
    case 'key-refused':
      return (
        <>
          Key refused. <SettingsLink onShow={onShowSettings}>Check key</SettingsLink>
        </>
      )
    case 'out-of-credits':
      return (
        <>
          Credits used up.{' '}
          <ActionLink href={OPENROUTER_CREDITS} external>
            Add credits
          </ActionLink>
        </>
      )
    case 'model-unavailable':
      return (
        <>
          Model unavailable. <SettingsLink onShow={onShowSettings}>Change model</SettingsLink>
        </>
      )
    case 'no-answer':
    case 'unusable-answer':
      return retryAfter
        ? `Sort failed. Retries ${retryWhen(retryAfter.date, retryAfter.displayTime, today)}`
        : 'Sort failed.'
  }
}

interface EntryActions {
  onOpenItem(entry: StoryEntry): void
  onOpenFeed(feedId: number): void
}

function jumpSectionsOf(stories: Stories, view: StoriesView, also: AlsoPartition): readonly JumpSection[] {
  if (stories.kind === 'unconfigured') return []
  const unsorted =
    stories.notYetSorted.length > 0
      ? [{ id: 'not-yet-sorted', name: 'Not yet sorted', byModel: false, count: stories.notYetSorted.length }]
      : []
  if (view === 'topics') {
    return [
      ...unsorted,
      ...stories.topics.map((topic) => ({
        id: `topic-${topic.topicId}`,
        name: topic.name,
        byModel: true,
        count: topicEntriesOf(topic).length,
      })),
    ]
  }
  return [
    ...unsorted,
    ...(stories.developing.length > 0
      ? [{ id: 'developing', name: 'Developing', byModel: false, count: stories.developing.length }]
      : []),
    ...(stories.standouts.length > 0
      ? [{ id: 'standouts', name: 'Standouts', byModel: false, count: stories.standouts.length }]
      : []),
    ...(also.all.length > 0
      ? [{ id: 'also-in-your-feeds', name: 'Also in your feeds', byModel: false, count: also.all.length }]
      : []),
  ]
}

function Arrangement({
  stories,
  view,
  also,
  entries,
  failure,
  ...actions
}: EntryActions & {
  readonly stories: Arranged
  readonly view: StoriesView
  readonly also: AlsoPartition
  readonly entries: readonly StoryEntry[]
  readonly failure: ReactNode
}) {
  const phone = usePhone()
  const { model, sortedAt, today, overview, developing, standouts, notYetSorted, topics } = stories
  const when = sortedAt ? sortedWhen(sortedAt.date, sortedAt.displayTime, today) : null
  const sorted = when ? `, sorted ${when}` : ''
  const modelName = unprefixed(model)
  const attribution = (
    <>
      Overview, briefings and <ModelText>italic lines</ModelText> by <bdi>{modelName}</bdi>
      {sorted}; titles are the publishers’ own.
    </>
  )
  const hasSorted = topics.length > 0 || developing.length > 0 || standouts.length > 0

  return (
    <div className="x-lands">
      <h1 className="visually-hidden">Digest</h1>
      {overview ? (
        <OverviewBand
          coverage={coverageOf(entries)}
          status={failure ?? (when ? <span className="x-grey x-num">Sorted {when}</span> : null)}
        >
          {overview}
        </OverviewBand>
      ) : (
        <p className={phone ? 'x-stories-note x-grey' : 'visually-hidden'}>
          {coverageOf(entries)}
          {sorted}. <ModelText>Italic</ModelText> lines are written by <bdi>{modelName}</bdi>; titles are the
          publishers’ own.
        </p>
      )}
      {hasSorted ? (
        <StoriesLensBar options={VIEW_OPTIONS} value={view} meta="Last 36 hours" onChange={STORIES_VIEW.choose} />
      ) : null}
      {notYetSorted.length > 0 ? (
        <Topic
          id="not-yet-sorted"
          name="Not yet sorted"
          byModel={false}
          coverage={coverageOf(notYetSorted)}
          status={overview ? null : failure}
        >
          {notYetSorted.map((entry) => (
            <Entry key={entry.feedItemId} entry={entry} {...actions} />
          ))}
        </Topic>
      ) : null}
      {view === 'front-page' ? (
        <FrontPageSections developing={developing} standouts={standouts} also={also} {...actions} />
      ) : (
        <TopicsSections topics={topics} {...actions} />
      )}
      {overview ? <p className={phone ? 'x-stories-note x-grey' : 'visually-hidden'}>{attribution}</p> : null}
      <Legend label={view === 'front-page' ? 'Section' : 'Topic'} title={attribution} />
    </div>
  )
}

function FrontPageSections({
  developing,
  standouts,
  also,
  ...actions
}: EntryActions & {
  readonly developing: readonly DevelopingStory[]
  readonly standouts: Arranged['standouts']
  readonly also: AlsoPartition
}) {
  const rhythmOf = useRhythmOf()
  const [expandedClusters, setExpandedClusters] = useState<ReadonlySet<number>>(() => new Set())
  const [openFolds, setOpenFolds] = useState<ReadonlySet<number>>(() => new Set())

  const toggleFold = (feedId: number) =>
    setOpenFolds((current) => {
      const next = new Set(current)
      if (next.has(feedId)) next.delete(feedId)
      else next.add(feedId)
      return next
    })

  return (
    <>
      {developing.length > 0 ? (
        <Topic
          id="developing"
          name="Developing"
          byModel={false}
          prominent
          coverage={counted(developing.length, 'story', 'stories')}
        >
          {developing.map((cluster) => (
            <DevelopingCluster
              key={cluster.developingId}
              cluster={cluster}
              expanded={expandedClusters.has(cluster.developingId)}
              onExpand={() =>
                setExpandedClusters((current) => {
                  const next = new Set(current)
                  next.add(cluster.developingId)
                  return next
                })
              }
              {...actions}
            />
          ))}
        </Topic>
      ) : null}
      {standouts.length > 0 ? (
        <Topic id="standouts" name="Standouts" byModel={false} prominent coverage={counted(standouts.length, 'pick')}>
          {standouts.map(({ entry, note }) => (
            <Entry key={entry.feedItemId} entry={entry} note={note} {...actions} />
          ))}
        </Topic>
      ) : null}
      {also.all.length > 0 ? (
        <Topic
          id="also-in-your-feeds"
          name="Also in your feeds"
          byModel={false}
          coverage={coverageOf(also.all)}
          sublabel={also.folded.length > 0 ? `${also.direct.length} shown, ${also.folded.length} folded` : undefined}
        >
          {also.direct.map((entry) => (
            <Entry key={entry.feedItemId} entry={entry} {...actions} />
          ))}
          {also.direct.length > 0 && also.folded.length > 0 ? <AlsoSplit /> : null}
          {also.folded.map((group) => {
            const latest = group.entries[0]
            if (!latest) return null
            return (
              <StoriesFold
                key={group.feedId}
                open={openFolds.has(group.feedId)}
                feedTitle={group.feedTitle}
                rhythm={rhythmOf(group.feedId)}
                count={counted(group.entries.length, 'Feed Item')}
                latest={latest.title}
                onToggle={() => toggleFold(group.feedId)}
              >
                {group.entries.map((entry) => (
                  <Entry key={entry.feedItemId} entry={entry} {...actions} />
                ))}
              </StoriesFold>
            )
          })}
        </Topic>
      ) : null}
    </>
  )
}

function DevelopingCluster({
  cluster,
  expanded,
  onExpand,
  ...actions
}: EntryActions & {
  readonly cluster: DevelopingStory
  readonly expanded: boolean
  onExpand(): void
}) {
  const publishers = new Set(cluster.entries.map((entry) => entry.feedId)).size
  const coverage = `${counted(publishers, 'publisher')}, ${counted(cluster.entries.length, 'Feed Item')}`
  const visible = expanded ? cluster.entries : representativeEntries(cluster.entries, MAX_CLUSTER_VISIBLE)
  const hiddenCount = cluster.entries.length - visible.length
  return (
    <Story
      sentence={cluster.sentence}
      coverage={coverage}
      nested={visible.map((entry) => <Entry key={entry.feedItemId} entry={entry} {...actions} />)}
      overflow={hiddenCount > 0 ? { label: `+${hiddenCount} more`, onExpand } : undefined}
    />
  )
}

function representativeEntries(entries: readonly StoryEntry[], limit: number): readonly StoryEntry[] {
  if (entries.length <= limit) return entries
  const chosen = new Set<number>()
  const seenFeeds = new Set<number>()
  for (const entry of entries) {
    if (chosen.size >= limit) break
    if (seenFeeds.has(entry.feedId)) continue
    seenFeeds.add(entry.feedId)
    chosen.add(entry.feedItemId)
  }
  for (const entry of entries) {
    if (chosen.size >= limit) break
    chosen.add(entry.feedItemId)
  }
  return entries.filter((entry) => chosen.has(entry.feedItemId))
}

function TopicsSections({
  topics,
  ...actions
}: EntryActions & {
  readonly topics: readonly TopicOf[]
}) {
  const rhythmOf = useRhythmOf()
  const [openTopics, setOpenTopics] = useState<ReadonlySet<number>>(() => new Set())
  const toggleTopic = (topicId: number) =>
    setOpenTopics((current) => {
      const next = new Set(current)
      if (next.has(topicId)) next.delete(topicId)
      else next.add(topicId)
      return next
    })

  return (
    <>
      {topics.map((topic) => (
        <TopicSectionView
          key={topic.topicId}
          topic={topic}
          rhythmOf={rhythmOf}
          open={openTopics.has(topic.topicId)}
          onToggle={() => toggleTopic(topic.topicId)}
          {...actions}
        />
      ))}
    </>
  )
}

function TopicSectionView({
  topic,
  rhythmOf,
  open,
  onToggle,
  ...actions
}: EntryActions & {
  readonly topic: TopicOf
  readonly rhythmOf: (feedId: number) => Rhythm
  readonly open: boolean
  onToggle(): void
}) {
  const entries = topicEntriesOf(topic)
  const byId = useMemo(() => new Map(entries.map((entry) => [entry.feedItemId, entry])), [entries])
  const rows = entries.map((entry) => <Entry key={entry.feedItemId} entry={entry} {...actions} />)
  const countLabel = counted(entries.length, 'Feed Item')

  return (
    <Topic
      id={`topic-${topic.topicId}`}
      name={topic.name}
      byModel
      coverage={coverageOf(entries)}
      briefing={
        topic.briefing.length > 0 ? (
          <Briefing
            parts={topic.briefing}
            targetOf={(feedItemId) => {
              const entry = byId.get(feedItemId)
              return entry ? { rhythm: rhythmOf(entry.feedId), title: entry.title } : undefined
            }}
            onOpenItem={(feedItemId) => {
              const entry = byId.get(feedItemId)
              if (entry) actions.onOpenItem(entry)
            }}
          />
        ) : undefined
      }
    >
      {topic.briefing.length > 0 ? (
        <TopicDisclosure open={open} label={`Show ${countLabel}`} openLabel={`Hide ${countLabel}`} onToggle={onToggle}>
          {rows}
        </TopicDisclosure>
      ) : (
        rows
      )}
    </Topic>
  )
}

function topicEntriesOf(topic: TopicOf): readonly StoryEntry[] {
  return topic.stories.flatMap((story) => story.entries)
}

function Entry({
  entry,
  note = null,
  onOpenItem,
  onOpenFeed,
}: EntryActions & {
  readonly entry: StoryEntry
  readonly note?: string | null
}) {
  const rhythmOf = useRhythmOf()
  return (
    <EntryRow
      item={entry}
      feed={
        <FeedLink feedId={entry.feedId} title={entry.feedTitle} rhythm={rhythmOf(entry.feedId)} onOpen={onOpenFeed} />
      }
      alsoIn={entry.alsoIn.map(({ feedTitle }) => feedTitle)}
      time={entryDate(entry.date)}
      note={note}
      onOpen={() => onOpenItem(entry)}
    />
  )
}

function coverageOf(entries: readonly StoryEntry[]): string {
  const feeds = new Set(entries.map(({ feedId }) => feedId))
  return `${counted(entries.length, 'Feed Item')} from ${counted(feeds.size, 'Feed')}`
}

function unprefixed(model: string): string {
  return model.slice(model.indexOf('/') + 1)
}
