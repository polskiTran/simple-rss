import { use, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  type DateKey,
  dateKeySchema,
  type DigestGroup,
  type DigestItem,
  digestParamsOf,
  type DigestStart,
} from '../../shared/api.js'
import { fetchDigest, fetchDigestCalendar } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { counted, dayTitle, longDay } from '../day-names.js'
import { playArrivals, playDayChange } from '../motion.js'
import { sectionPath, useKept } from '../routing.js'
import { useStoredChoice } from '../stored-choice.js'
import {
  Action,
  ActionLink,
  DayCalendar,
  FeedLink,
  FoldToggle,
  ItemRow,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  OlderDays,
  Options,
  Row,
  SaveAction,
  Section,
  SubscriptionsContext,
  TitleLink,
  useRhythmOf,
  withSaved,
} from '../ui/index.js'
import { usePagedResource, useResource, valueInView } from '../use-resource.js'
import {
  DIGEST_LAYOUT,
  type DigestLayout,
  LAYOUT_LABELS,
  Pictures,
  type RowActions,
  useFold,
} from './digest-layouts.js'
import { FIREHOSE_TREATMENT, type FirehoseTreatment, splitDay, timeSpan } from './firehose.js'

interface DigestScreenProps {
  readonly start: DigestStart
  onStart(start: DigestStart): void
  onOpenItem(feedItemId: number): void
  onOpenFeed(feedId: number): void
  onShowFeeds(): void
}

export function DigestScreen({ start, onStart, onOpenItem, onOpenFeed, onShowFeeds }: DigestScreenProps) {
  useScreenTitle('Digest')
  const [calendar] = useResource('calendar', fetchDigestCalendar)
  const [through, keepThrough] = useKept('through', dateKeySchema)
  const [state, { retry, set, loadMore, older }] = usePagedResource(
    digestParamsOf(start).toString(),
    (from: DateKey | undefined, signal) => fetchDigest(from ? { from } : { ...start, through }, signal),
    (shown, page) => ({ ...shown, groups: [...shown.groups, ...page.groups], nextFrom: page.nextFrom }),
  )
  const oldestShown = state.kind === 'loaded' ? state.value.groups.at(-1)?.date : undefined
  useEffect(() => {
    if (oldestShown) keepThrough(oldestShown)
  }, [oldestShown, keepThrough])

  const treatment = useStoredChoice(FIREHOSE_TREATMENT)
  const layout = useStoredChoice(DIGEST_LAYOUT)
  const { rhythms } = use(SubscriptionsContext)
  const rhythmOf = useRhythmOf()
  const isFirehose = (feedId: number) => rhythmOf(feedId) === 'firehose'
  const digest = valueInView(state)
  const days = valueInView(calendar)
  const today = digest?.today ?? days?.today
  const actions: RowActions = {
    onOpenItem,
    onOpenFeed,
    onSaved: (feedItemId, saved) =>
      set((current) => ({
        ...current,
        groups: current.groups.map((group) => ({ ...group, items: withSaved(group.items, feedItemId, saved) })),
      })),
  }

  const [picking, setPicking] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const shownDays = useRef<{ readonly first: string; readonly count: number }>(undefined)
  const firstDay = digest?.groups[0]?.date
  const dayCount = digest?.groups.length ?? 0
  useLayoutEffect(() => {
    const before = shownDays.current
    shownDays.current = firstDay === undefined ? undefined : { first: firstDay, count: dayCount }
    if (!before || !list.current || firstDay === undefined) return
    if (firstDay !== before.first) playDayChange(list.current, firstDay < before.first ? 'older' : 'newer')
    else if (dayCount > before.count)
      playArrivals([...list.current.querySelectorAll(':scope > .x-day')].slice(before.count))
  }, [firstDay, dayCount])
  const ready = digest !== undefined && rhythms !== undefined

  const empty = ready && digest.groups.every((group) => group.items.length === 0)
  const notice =
    days?.subscriptions === 0 ? (
      <>
        No Feeds yet.{' '}
        <ActionLink href={sectionPath('feeds')} onNavigate={onShowFeeds}>
          Add a Feed
        </ActionLink>
      </>
    ) : empty ? (
      start.from === undefined ? (
        <>
          Nothing yet. Feed Items land here as your Feeds publish.{' '}
          <ActionLink href={sectionPath('feeds')} onNavigate={onShowFeeds}>
            See your Feeds
          </ActionLink>
        </>
      ) : (
        'Nothing on or before this day.'
      )
    ) : state.kind === 'unavailable' || state.kind === 'unreachable' ? (
      <LoadFailure subject="The Digest" kind={state.kind} onRetry={retry} />
    ) : null

  if (!ready && !notice) {
    return (
      <div key="waiting" className="x-digest">
        <Ledger>
          <LedgerRow label="" mobile="side">
            <span className="x-grey x-waiting">Loading the Digest</span>
          </LedgerRow>
        </Ledger>
      </div>
    )
  }

  return (
    <div className="x-digest x-lands">
      <Ledger>
        <h1 className="visually-hidden">Digest</h1>
        {notice ? (
          <LedgerRow label="" mobile="side">
            {notice}
          </LedgerRow>
        ) : null}
        <LedgerRow label="Layout" mobile="side">
          <Options
            label="Layout"
            options={DIGEST_LAYOUT.options.map((option) => ({ value: option, label: LAYOUT_LABELS[option] }))}
            value={layout}
            onChange={DIGEST_LAYOUT.choose}
          />
        </LedgerRow>
        <LedgerRow label="Firehose" mobile="side">
          <Options
            label="Firehose"
            options={[
              { value: 'fold', label: 'Fold' },
              { value: 'lane', label: 'Lane' },
            ]}
            value={treatment}
            onChange={FIREHOSE_TREATMENT.choose}
          />
        </LedgerRow>
        {today ? (
          <LedgerRow label="Day" mobile="side">
            <Action aria-expanded={picking} onClick={() => setPicking((shown) => !shown)}>
              {longDay(start.from ?? today)}
            </Action>
            {picking && days ? (
              <DayCalendar
                label="Days"
                today={today}
                days={days.days}
                current={start.from ?? today}
                onPick={(date) => {
                  setPicking(false)
                  onStart({ from: date === days.today ? undefined : date })
                }}
              />
            ) : null}
          </LedgerRow>
        ) : null}
      </Ledger>

      {ready ? (
        <div ref={list} aria-busy={state.kind === 'loading'}>
          {digest.groups.map((group) => (
            <Day
              key={group.date}
              group={group}
              today={digest.today}
              treatment={treatment}
              layout={layout}
              isFirehose={isFirehose}
              actions={actions}
            />
          ))}
          <OlderDays nextFrom={digest.nextFrom} older={older} onMore={loadMore} />
        </div>
      ) : null}

      {layout === 'index' ? (
        <Legend
          label="Day"
          title="Title"
          feed="Feed"
          time="Time"
          lane={treatment === 'lane' ? 'Firehose' : undefined}
        />
      ) : null}
    </div>
  )
}

function Day({
  group,
  today,
  treatment,
  layout,
  isFirehose,
  actions,
}: {
  readonly group: DigestGroup
  readonly today: DateKey
  readonly treatment: FirehoseTreatment
  readonly layout: DigestLayout
  readonly isFirehose: (feedId: number) => boolean
  readonly actions: RowActions
}) {
  const rhythmOf = useRhythmOf()
  const { rows, lane } = splitDay(group.items, isFirehose, treatment)
  const heading = `day-${group.date}`
  const feedOf = (item: DigestItem) => (
    <FeedLink feedId={item.feedId} title={item.feedTitle} rhythm={rhythmOf(item.feedId)} onOpen={actions.onOpenFeed} />
  )
  const laneAside =
    lane.length > 0 ? (
      <aside className="x-lane" aria-label={`Firehose, ${dayTitle(group.date, today)}`}>
        <p className="x-lane-head">Firehose, {counted(lane.length, 'Feed Item')}</p>
        {lane.map((item) => (
          <div key={item.feedItemId} className="x-lane-item">
            <TitleLink item={item} onOpen={actions.onOpenItem} />
            <div className="x-lane-meta">
              {feedOf(item)}
              {item.displayTime ? <span className="x-grey x-time">, {item.displayTime}</span> : null}
              <SaveAction
                feedItemId={item.feedItemId}
                title={item.title}
                saved={item.saved}
                onSaved={(saved) => actions.onSaved(item.feedItemId, saved)}
              />
            </div>
          </div>
        ))}
      </aside>
    ) : undefined

  return (
    <Section
      id={heading}
      label={dayTitle(group.date, today)}
      lane={treatment === 'lane'}
      aside={laneAside}
      customBody={
        layout !== 'index' ? <Pictures layout={layout} date={group.date} rows={rows} actions={actions} /> : undefined
      }
    >
      {rows.map((row) =>
        row.kind === 'item' ? (
          <ItemRow
            key={row.item.feedItemId}
            item={row.item}
            feed={feedOf(row.item)}
            onOpen={actions.onOpenItem}
            onSaved={actions.onSaved}
          />
        ) : (
          <Fold key={`fold ${row.feedId}`} date={group.date} items={row.items} actions={actions} />
        ),
      )}
    </Section>
  )
}

function Fold({
  date,
  items,
  actions,
}: {
  readonly date: DateKey
  readonly items: readonly DigestItem[]
  readonly actions: RowActions
}) {
  const rhythmOf = useRhythmOf()
  const [latest] = items
  const { open, box, kept, toggle } = useFold<HTMLDivElement, HTMLDivElement>(date, latest?.feedId)
  if (!latest) return null
  return (
    <div ref={box} className="x-fold" data-open={open ? '' : undefined}>
      <Row
        ref={kept}
        className="x-fold-head"
        main={
          <FoldToggle
            open={open}
            count={counted(items.length, 'Feed Item')}
            feedTitle={latest.feedTitle}
            latest={latest.title}
            onToggle={() => void toggle()}
          />
        }
        feed={
          <FeedLink
            feedId={latest.feedId}
            title={latest.feedTitle}
            rhythm={rhythmOf(latest.feedId)}
            onOpen={actions.onOpenFeed}
          />
        }
        end={timeSpan(items)}
      />
      {open ? (
        <div className="x-fold-body">
          {items.map((item) => (
            <ItemRow key={item.feedItemId} item={item} onOpen={actions.onOpenItem} onSaved={actions.onSaved} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
