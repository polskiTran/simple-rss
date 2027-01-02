import type { ReactNode } from 'react'
import {
  type MarkedText,
  type SearchResult,
  type SearchScope,
  type SearchSort,
  searchParamsOf,
} from '../../shared/api.js'
import type { Rhythm } from '../../shared/rhythm.js'
import { ApiError, fetchSearchResults } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { counted, dayAndTime } from '../day-names.js'
import { SEARCH_SCOPE_COPY } from '../search-scope.js'
import {
  Action,
  ActionCell,
  cellChoice,
  FeedLink,
  FeedRow,
  ItemRow,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  Section,
  Skeleton,
  useRhythmOf,
  withSaved,
} from '../ui/index.js'
import { useResource, valueInView } from '../use-resource.js'
import type { ReaderGlimpse } from './reader-screen.js'

const SCOPE_ICONS = {
  everywhere: 'scope-everywhere',
  saved: 'scope-library',
  subscriptions: 'scope-feeds',
  feed: 'scope-feed',
} as const satisfies Record<SearchScope['kind'], 'scope-everywhere' | 'scope-library' | 'scope-feeds' | 'scope-feed'>

const SCOPE_LABELS = {
  everywhere: 'Everywhere',
  saved: 'Library',
  subscriptions: 'Feeds',
  feed: 'This feed',
} as const satisfies Record<SearchScope['kind'], string>

interface SearchScreenProps {
  readonly query: string
  readonly scope: SearchScope
  readonly sort: SearchSort
  readonly originScope: SearchScope
  onScope(scope: SearchScope): void
  onSort(sort: SearchSort): void
  onOpenItem(feedItemId: number, glimpse: ReaderGlimpse): void
  onOpenFeed(feedId: number): void
}

export function SearchScreen({
  query,
  scope,
  sort,
  originScope,
  onScope,
  onSort,
  onOpenItem,
  onOpenFeed,
}: SearchScreenProps) {
  useScreenTitle('Search')
  const line = query.trim()
  const [found, { retry, set }] = useResource(searchParamsOf(line, scope, sort).toString(), (signal) =>
    fetchSearchResults(line, scope, sort, signal),
  )
  const rhythmOf = useRhythmOf()
  const answer = valueInView(found)
  const results = answer && 'results' in answer ? answer.results : []
  const subscriptions = answer && 'subscriptions' in answer ? answer.subscriptions : []
  const scoped = scope.kind !== 'everywhere' ? scope : originScope.kind !== 'everywhere' ? originScope : undefined
  const place = answer?.scope === 'feed' ? answer.feed.title : SEARCH_SCOPE_COPY[scope.kind].place
  const gone = found.kind === 'unavailable' && found.error instanceof ApiError && found.error.status === 404
  const failed = found.kind === 'unavailable' || found.kind === 'unreachable'
  const tally = answer
    ? answer.scope === 'subscriptions'
      ? counted(subscriptions.length, 'feed')
      : counted(results.length, 'item')
    : failed
      ? null
      : place
        ? `Searching ${place}…`
        : 'Searching…'
  const saved = (feedItemId: number, isSaved: boolean) =>
    set((current) =>
      'results' in current ? { ...current, results: withSaved(current.results, feedItemId, isSaved) } : current,
    )

  const choices = [
    ...(scoped
      ? [
          cellChoice(
            'Search in',
            [
              {
                value: 'scoped',
                label: answer?.scope === 'feed' ? answer.feed.title : SCOPE_LABELS[scoped.kind],
                icon: SCOPE_ICONS[scoped.kind],
              },
              {
                value: 'everywhere',
                label: SCOPE_LABELS.everywhere,
                icon: 'scope-everywhere',
              },
            ],
            scope.kind === 'everywhere' ? 'everywhere' : 'scoped',
            (chosen) => onScope(chosen === 'everywhere' ? { kind: 'everywhere' } : scoped),
          ),
        ]
      : []),
    ...(scope.kind === 'subscriptions'
      ? []
      : [
          cellChoice(
            'Order',
            [
              { value: 'best', label: 'Best match', shortLabel: 'Best', icon: 'order-best' },
              { value: 'newest', label: 'Newest', icon: 'order-newest' },
            ],
            sort,
            onSort,
          ),
        ]),
  ]

  const [firstChoice, ...restChoices] = choices

  return (
    <div>
      {firstChoice ? <ActionCell name="Search" view={[firstChoice, ...restChoices]} /> : null}
      <Ledger>
        <LedgerRow label="Search" mobile="side">
          <h1 className="x-search-query">“{line}”</h1>{' '}
          <span className="x-grey" role="status">
            {tally}
          </span>
        </LedgerRow>
        {gone ? (
          <LedgerRow label="">
            Feed not found. <Action onClick={() => onScope({ kind: 'everywhere' })}>Search everywhere</Action>
          </LedgerRow>
        ) : found.kind === 'unavailable' || found.kind === 'unreachable' ? (
          <LedgerRow label="">
            <LoadFailure subject="Search" kind={found.kind} onRetry={retry} />
          </LedgerRow>
        ) : answer && results.length === 0 && subscriptions.length === 0 ? (
          <LedgerRow label="">
            <span role="status">{place ? `No matches in ${place}.` : 'No matches.'}</span>
          </LedgerRow>
        ) : null}
      </Ledger>

      {answer ? (
        <section aria-label="Search results" aria-busy={found.kind === 'loading'}>
          {subscriptions.length > 0 ? (
            <Section id="search-feeds" label="Feeds">
              {subscriptions.map((feed) => (
                <FeedRow key={feed.feedId} feed={feed} onOpen={onOpenFeed} />
              ))}
            </Section>
          ) : null}
          {[...Map.groupBy(results, (result) => result.feedId)].map(([feedId, matches]) => (
            <FeedMatches
              key={feedId}
              feedId={feedId}
              matches={matches}
              today={answer.today}
              rhythm={rhythmOf(feedId)}
              narrowed={scope.kind !== 'everywhere'}
              onNarrow={() => onScope({ kind: 'feed', feedId })}
              onOpenItem={onOpenItem}
              onOpenFeed={onOpenFeed}
              onSaved={saved}
            />
          ))}
        </section>
      ) : failed ? null : (
        <Skeleton shape="rows" plain labelLines={scope.kind === 'everywhere' ? 3 : 2} />
      )}

      {results.length > 0 ? <Legend label="Feed" title="Title" time="Day" /> : null}
    </div>
  )
}

function FeedMatches({
  feedId,
  matches,
  today,
  rhythm,
  narrowed,
  onNarrow,
  onOpenItem,
  onOpenFeed,
  onSaved,
}: {
  readonly feedId: number
  readonly matches: readonly SearchResult[]
  readonly today: SearchResult['date']
  readonly rhythm: Rhythm
  readonly narrowed: boolean
  onNarrow(): void
  onOpenItem(feedItemId: number, glimpse: ReaderGlimpse): void
  onOpenFeed(feedId: number): void
  onSaved(feedItemId: number, saved: boolean): void
}) {
  const [first] = matches
  if (!first) return null
  return (
    <Section
      id={`search-feed-${feedId}`}
      plain
      label={<FeedLink feedId={feedId} title={first.feedTitle} rhythm={rhythm} onOpen={onOpenFeed} />}
      labelExtra={
        <>
          <span className="x-grey">{counted(matches.length, 'item')}</span>
          {narrowed ? null : (
            <Action look="tonal" onClick={onNarrow}>
              Only this feed
            </Action>
          )}
        </>
      }
    >
      {matches.map((result) => (
        <ItemRow
          key={result.feedItemId}
          item={{
            feedItemId: result.feedItemId,
            title: result.title.text,
            saved: result.saved,
            displayTime: result.displayTime,
          }}
          title={marked(result.title)}
          snippet={result.snippet ? marked(result.snippet) : undefined}
          time={dayAndTime(result.date, result.displayTime, today)}
          onOpen={() => onOpenItem(result.feedItemId, { ...result, title: result.title.text, today })}
          onSaved={onSaved}
        />
      ))}
    </Section>
  )
}

function marked({ text, matches }: MarkedText): ReactNode {
  const parts: ReactNode[] = []
  let shown = 0
  for (const [start, end] of matches) {
    parts.push(
      text.slice(shown, start),
      <mark key={start} className="x-match">
        {text.slice(start, end)}
      </mark>,
    )
    shown = end
  }
  parts.push(text.slice(shown))
  return parts
}
