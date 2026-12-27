import { use, useEffect, useEffectEvent, useState, useTransition } from 'react'
import type { SubscriptionSummary } from '../../shared/api.js'
import { RHYTHM_LABELS, RHYTHMS, rhythmOf } from '../../shared/rhythm.js'
import { type FailureKind, refreshFeed } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { counted } from '../day-names.js'
import { retryFailure, unavailableNote } from '../feed-language.js'
import {
  Action,
  ActionCell,
  FeedRow,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  Notice,
  Section,
  Skeleton,
  SubscriptionsContext,
} from '../ui/index.js'
import { AddFeedRows } from './add-feed.js'

const POLL_INTERVAL_MS = 2_000
const POLL_ROUNDS = 30

export function FeedsScreen({
  failure,
  onOpenFeed,
  onSubscribed,
  onReload,
}: {
  readonly failure: FailureKind | undefined
  onOpenFeed(feedId: number): void
  onSubscribed(feedId: number): void
  onReload(): void
}) {
  useScreenTitle('Feeds')
  const { list } = use(SubscriptionsContext)
  const [round, setRound] = useState(0)
  const [notice, setNotice] = useState('')
  const waiting = list?.some((feed) => feed.availability.state === 'unchecked') ?? false
  const asking = waiting && round < POLL_ROUNDS
  const poll = useEffectEvent(() => {
    setRound((done) => done + 1)
    onReload()
  })

  useEffect(() => {
    if (!asking) return
    const timer = window.setTimeout(poll, POLL_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [asking, round, list])

  const retry = async (feedId: number) => {
    try {
      await refreshFeed(feedId)
      setNotice('The Feed answered.')
    } catch (error) {
      setNotice(retryFailure(error))
    }
    onReload()
  }

  const tiers = RHYTHMS.flatMap((rhythm) => {
    const members = (list ?? [])
      .filter((feed) => rhythmOf(feed.cadence) === rhythm)
      .toSorted((left, right) => left.title.localeCompare(right.title))
    return members.length > 0 ? [{ rhythm, members }] : []
  })

  return (
    <div>
      <ActionCell
        name="Feeds"
        revision={list === undefined ? 'loading' : 'loaded'}
        opens={list?.length === 0}
        note={list && list.length > 0 ? counted(list.length, 'Subscription') : undefined}
        actions={[
          {
            kind: 'form',
            node: (
              <AddFeedRows
                onSubscribed={({ subscription }) => onSubscribed(subscription.feedId)}
                onImported={() => {
                  setRound(0)
                  onReload()
                }}
              />
            ),
          },
        ]}
      />
      {list === undefined && failure ? (
        <Ledger>
          <LedgerRow label={<h1 className="visually-hidden">Feeds</h1>}>
            <LoadFailure subject="The Feeds" kind={failure} onRetry={onReload} />
          </LedgerRow>
        </Ledger>
      ) : list === undefined ? (
        <>
          <h1 className="visually-hidden">Feeds</h1>
          <Skeleton shape="rows" of="feeds" label="Loading the Feeds" />
        </>
      ) : list.length > 0 ? (
        <h1 className="visually-hidden">Feeds</h1>
      ) : (
        <Ledger>
          <LedgerRow label={<h1 className="visually-hidden">Feeds</h1>}>No Feeds yet.</LedgerRow>
        </Ledger>
      )}
      <Notice aria-live="polite">
        {list && failure && !asking ? <LoadFailure subject="The Feeds" kind={failure} onRetry={onReload} /> : notice}
      </Notice>

      {tiers.map(({ rhythm, members }) => (
        <Section key={rhythm} id={`rhythm-${rhythm}`} label={RHYTHM_LABELS[rhythm]} rhythm={rhythm}>
          {members.map((feed) => (
            <FeedRow key={feed.feedId} feed={feed} onOpen={onOpenFeed}>
              <Availability feed={feed} onRetryStart={() => setNotice('')} onRetry={retry} />
            </FeedRow>
          ))}
        </Section>
      ))}

      {tiers.length > 0 ? <Legend label="Rhythm" title="Feed" feed="Site" time="30 days" /> : null}
    </div>
  )
}

function Availability({
  feed,
  onRetryStart,
  onRetry,
}: {
  readonly feed: SubscriptionSummary
  onRetryStart(): void
  onRetry(feedId: number): Promise<void>
}) {
  const [retrying, startRetry] = useTransition()
  const { availability } = feed
  if (availability.state === 'unchecked') return <span className="x-feed-status x-grey">Waiting for first check</span>
  if (availability.state !== 'unavailable') return null
  return (
    <span className="x-feed-status">
      <span className="x-grey">{unavailableNote(availability)}</span>{' '}
      <Action
        busy={retrying}
        aria-label={`Retry ${feed.title}`}
        onClick={() => {
          if (retrying) return
          onRetryStart()
          startRetry(() => onRetry(feed.feedId))
        }}
      >
        {retrying ? 'Retrying' : 'Retry'}
      </Action>
    </span>
  )
}
