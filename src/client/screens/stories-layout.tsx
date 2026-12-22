import { type ReactNode, use, useEffect, useEffectEvent, useMemo } from 'react'
import { z } from 'zod'
import type { DateKey, Stories, Story as StoryOf, StoryEntry } from '../../shared/api.js'
import { fetchStories } from '../api.js'
import { counted, entryTime, sortedWhen } from '../day-names.js'
import { settingsPath, useKept } from '../routing.js'
import {
  ActionCell,
  ActionLink,
  type CellChoice,
  FeedLink,
  ItemRow,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  ModelText,
  Skeleton,
  Story,
  SubscriptionsContext,
  Topic,
  TopicList,
  usePhone,
  useRhythmOf,
} from '../ui/index.js'
import { useResource } from '../use-resource.js'
import { entriesOf, type HeldStories } from './held-stories.js'
import type { ReaderGlimpse } from './reader-screen.js'

type Arranged = Extract<Stories, { kind: 'arranged' }>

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

export function StoriesLayout({
  revision,
  layout,
  held,
  ...props
}: StoriesLayoutProps & { readonly revision: string | undefined; readonly layout: CellChoice }) {
  const { rhythms } = use(SubscriptionsContext)
  const [visit, keepVisit] = useKept('stories', z.number())
  const open = held?.visit === visit ? held : undefined
  const sections = useMemo(() => (open && rhythms ? sectionsOf(open.stories) : []), [open, rhythms])
  return (
    <>
      <ActionCell
        name="Digest"
        revision={revision}
        time={
          sections.length > 0
            ? {
                label: 'Topics',
                summary: 'Last 36 hours',
                node: (
                  <TopicList
                    topics={sections.map(({ id, name, byModel, entries }) => ({
                      id,
                      name,
                      byModel,
                      count: entries.length,
                    }))}
                  />
                ),
              }
            : undefined
        }
        view={[layout]}
      />
      <StoriesPage held={open} keepVisit={keepVisit} sections={sections} {...props} />
    </>
  )
}

function StoriesPage({
  held,
  keepVisit,
  sections,
  noFeeds,
  actions,
}: StoriesLayoutProps & { readonly sections: readonly TopicSection[]; keepVisit(visit: number): void }) {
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
  if (!rhythms) return <StoriesWaiting />
  const failure = stories.failure ? (
    <SortingFailure failure={stories.failure} onShowSettings={actions.onShowSettings} />
  ) : null
  if (entries.length === 0) {
    return (
      <StoriesNotice>
        {failure ? <p>{failure}</p> : null}
        <p>Nothing in the last 36 hours.</p>
      </StoriesNotice>
    )
  }
  return (
    <Arrangement
      stories={stories}
      sections={sections}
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

function SettingsLink({ onShow }: { onShow(): void }) {
  return (
    <ActionLink href={settingsPath('stories')} onNavigate={onShow}>
      Settings
    </ActionLink>
  )
}

function SortingFailure({
  failure,
  onShowSettings,
}: {
  readonly failure: NonNullable<Arranged['failure']>
  onShowSettings(): void
}) {
  switch (failure) {
    case 'key-refused':
      return (
        <>
          OpenRouter refused the key. Check it in <SettingsLink onShow={onShowSettings} />.
        </>
      )
    case 'out-of-credits':
      return 'Your OpenRouter credits are used up. Stories resume once you add more.'
    case 'model-unavailable':
      return (
        <>
          OpenRouter can’t offer this model right now. Pick another in <SettingsLink onShow={onShowSettings} />, or
          wait.
        </>
      )
    case 'no-answer':
      return 'OpenRouter didn’t answer the last sorting. It tries again in an hour.'
    case 'unusable-answer':
      return 'The last sorting couldn’t be read. Stories try again in 6 hours.'
  }
}

interface EntryActions {
  onOpenItem(entry: StoryEntry): void
  onOpenFeed(feedId: number): void
}

interface TopicSection {
  readonly id: string
  readonly name: string
  readonly byModel: boolean
  readonly stories: readonly StoryOf[]
  readonly entries: readonly StoryEntry[]
}

function sectionsOf(stories: Stories): readonly TopicSection[] {
  if (stories.kind === 'unconfigured') return []
  const { notYetSorted, topics } = stories
  const unsorted: TopicSection = {
    id: 'not-yet-sorted',
    name: 'Not yet sorted',
    byModel: false,
    stories: notYetSorted.map((entry) => ({
      storyId: entry.feedItemId,
      sentence: null,
      publishers: [],
      entries: [entry],
    })),
    entries: notYetSorted,
  }
  return [
    ...(notYetSorted.length > 0 ? [unsorted] : []),
    ...topics.map(({ topicId, name, stories }) => ({
      id: `topic-${topicId}`,
      name,
      byModel: true,
      stories,
      entries: stories.flatMap((story) => story.entries),
    })),
  ]
}

function Arrangement({
  stories: { model, sortedAt, today },
  sections,
  entries,
  failure,
  ...actions
}: EntryActions & {
  readonly stories: Arranged
  readonly sections: readonly TopicSection[]
  readonly entries: readonly StoryEntry[]
  readonly failure: ReactNode
}) {
  const phone = usePhone()
  const sorted = sortedAt ? `, sorted ${sortedWhen(sortedAt.date, sortedAt.displayTime, today)}` : ''
  return (
    <div className="x-lands">
      <h1 className="visually-hidden">Digest</h1>
      {failure ? (
        <Ledger>
          <LedgerRow label="" mobile="side">
            <p>{failure}</p>
          </LedgerRow>
        </Ledger>
      ) : null}
      <p className={phone ? 'x-stories-note x-grey' : 'visually-hidden'}>
        {coverageOf(entries)}
        {sorted}. <ModelText>Italic</ModelText> lines are written by <bdi>{unprefixed(model)}</bdi>; titles are the
        publishers’ own.
      </p>
      {sections.map(({ id, name, byModel, stories, entries }) => (
        <Topic key={id} id={id} name={name} byModel={byModel} coverage={coverageOf(entries)}>
          {stories.map((story) => (
            <TopicStory key={story.storyId} story={story} today={today} {...actions} />
          ))}
        </Topic>
      ))}
      <Legend
        label="Topic"
        title={
          <>
            Title, <ModelText>{`with a line by ${unprefixed(model)}`}</ModelText>
            {sorted}
          </>
        }
        feed="Feed"
        time="Time"
      />
    </div>
  )
}

function TopicStory({
  story: { entries, publishers, sentence },
  today,
  ...actions
}: EntryActions & { readonly story: StoryOf; readonly today: DateKey }) {
  const severalPublishers = publishers.length > 1
  const rows = entries.map((entry) => (
    <Entry key={entry.feedItemId} entry={entry} today={today} withGist={!severalPublishers} {...actions} />
  ))
  if (severalPublishers) {
    return (
      <Story
        sentence={sentence}
        coverage={`${counted(publishers.length, 'publisher')}, ${counted(entries.length, 'Feed Item')}`}
        nested={rows}
      />
    )
  }
  const [lead, ...rest] = rows
  return <Story lead={lead} nested={rest.length > 0 ? rest : undefined} />
}

function Entry({
  entry,
  today,
  withGist,
  onOpenItem,
  onOpenFeed,
}: EntryActions & {
  readonly entry: StoryEntry
  readonly today: DateKey
  readonly withGist: boolean
}) {
  const rhythmOf = useRhythmOf()
  return (
    <ItemRow
      item={entry}
      gist={withGist ? entry.gist : null}
      feed={
        <FeedLink feedId={entry.feedId} title={entry.feedTitle} rhythm={rhythmOf(entry.feedId)} onOpen={onOpenFeed} />
      }
      alsoIn={entry.alsoIn.map(({ feedTitle }) => feedTitle)}
      time={entryTime(entry.date, entry.displayTime, today)}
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
