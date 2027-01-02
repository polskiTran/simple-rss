import { useState } from 'react'
import { z } from 'zod'
import type { LibraryItem } from '../../shared/api.js'
import { fetchLibrary } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { monthName, relativeDay, shortDate } from '../day-names.js'
import { useKept } from '../routing.js'
import {
  ActionCell,
  cellChoice,
  FeedLink,
  ItemRow,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  OlderDays,
  Section,
  Skeleton,
  useRhythmOf,
} from '../ui/index.js'
import { usePagedResource, valueInView } from '../use-resource.js'
import type { ReaderGlimpse } from './reader-screen.js'

const ORDERS = [
  { value: 'newest', label: 'Newest', shortLabel: 'Newest', icon: 'order-newest' },
  { value: 'oldest', label: 'Oldest', shortLabel: 'Oldest', icon: 'order-oldest' },
  { value: 'feed', label: 'By feed', shortLabel: 'By feed', icon: 'order-feed' },
] as const
const orderSchema = z.enum(['newest', 'oldest', 'feed'])
type Order = z.infer<typeof orderSchema>

interface LibraryScreenProps {
  onOpenItem(feedItemId: number, glimpse: ReaderGlimpse): void
  onOpenFeed(feedId: number): void
}

export function LibraryScreen({ onOpenItem, onOpenFeed }: LibraryScreenProps) {
  useScreenTitle('Library')
  const [kept, keepOrder] = useKept('order', orderSchema)
  const order: Order = kept ?? 'newest'
  const fetchOrder = order === 'feed' ? 'newest' : order
  const [state, { retry, loadMore, older }] = usePagedResource(
    fetchOrder,
    (cursor: string | undefined, signal) => fetchLibrary(fetchOrder, cursor, signal),
    (shown, page) => ({ ...page, items: [...shown.items, ...page.items] }),
  )
  const [unsaved, setUnsaved] = useState<ReadonlySet<number>>(new Set())
  const rhythmOf = useRhythmOf()
  const library = valueInView(state)

  const mark = (feedItemId: number, saved: boolean) =>
    setUnsaved((current) => {
      const next = new Set(current)
      if (saved) next.delete(feedItemId)
      else next.add(feedItemId)
      return next
    })

  const feedName = (item: LibraryItem) =>
    item.subscribed ? (
      <FeedLink feedId={item.feedId} title={item.feedTitle} rhythm={rhythmOf(item.feedId)} onOpen={onOpenFeed} />
    ) : (
      <span className="x-grey" dir="auto" title="No longer subscribed">
        {item.feedTitle}
      </span>
    )

  const chooseOrder = (next: Order) => {
    keepOrder(next === 'newest' ? undefined : next)
    if ((next === 'feed' ? 'newest' : next) !== fetchOrder) setUnsaved(new Set())
  }
  const listed = library !== undefined && library.total > 0
  const byFeed = order === 'feed'
  const groups = library
    ? byFeed
      ? [...Map.groupBy(library.items, (item) => item.feedId)].map(([feedId, items]) => ({
          key: `feed-${feedId}`,
          label: items[0] ? feedName(items[0]) : null,
          items,
        }))
      : [...Map.groupBy(library.items, (item) => item.savedDate.slice(0, 7))].map(([month, items]) => ({
          key: `month-${month}`,
          label: monthName(month, library.today),
          items,
        }))
    : []

  return (
    <div className="x-library">
      <ActionCell
        name="Library"
        note={listed ? `${(library.total - unsaved.size).toLocaleString('en-GB')} saved` : undefined}
        view={[cellChoice('Order', ORDERS, order, chooseOrder)]}
      />
      {listed ? (
        <h1 className="visually-hidden">Library</h1>
      ) : state.kind === 'loading' && !library ? (
        <>
          <h1 className="visually-hidden">Library</h1>
          <Skeleton shape="rows" label="Loading Library" plain={byFeed} />
        </>
      ) : (
        <Ledger>
          <LedgerRow label={<h1 className="visually-hidden">Library</h1>} mobile="side">
            {library ? (
              'Nothing saved yet.'
            ) : state.kind === 'unavailable' || state.kind === 'unreachable' ? (
              <LoadFailure subject="Library" kind={state.kind} onRetry={retry} />
            ) : null}
          </LedgerRow>
        </Ledger>
      )}

      {library ? (
        <div className={byFeed ? 'x-plain x-lands' : 'x-lands'} aria-busy={state.kind === 'loading'}>
          {groups.map((group) => (
            <Section key={group.key} id={group.key} label={group.label}>
              {group.items.map((item) => {
                const saved = !unsaved.has(item.feedItemId)
                return (
                  <ItemRow
                    key={item.feedItemId}
                    item={{ feedItemId: item.feedItemId, title: item.title, saved, displayTime: null }}
                    unsaved={!saved}
                    feed={byFeed ? undefined : feedName(item)}
                    time={relativeDay(item.savedDate, library.today) ?? shortDate(item.savedDate, library.today)}
                    onOpen={() => onOpenItem(item.feedItemId, { ...item, today: library.today })}
                    onSaved={mark}
                  />
                )
              })}
            </Section>
          ))}
          <OlderDays nextFrom={library.nextCursor} older={older} noun="items" onMore={loadMore} />
        </div>
      ) : null}

      {library && library.total > 0 ? (
        <Legend label={byFeed ? 'Feed' : 'Month'} title="Title" feed={byFeed ? undefined : 'Feed'} time="Saved" />
      ) : null}
    </div>
  )
}
