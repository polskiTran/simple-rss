import { use, useEffect, useEffectEvent, useState, useTransition } from 'react'
import type { OpmlImportReport, SubscriptionSummary } from '../../shared/api.js'
import { RHYTHM_LABELS, RHYTHMS, rhythmOf } from '../../shared/rhythm.js'
import { type FailureKind, importOpml, refreshFeed } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { counted } from '../day-names.js'
import { retryFailure, unavailableNote } from '../feed-language.js'
import { importFailure } from '../feed-lookup.js'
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
  const [adding, setAdding] = useState(false)
  const [importing, startImporting] = useTransition()
  const [retryingAll, startRetryingAll] = useTransition()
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
      setNotice('Refreshed.')
    } catch (error) {
      setNotice(retryFailure(error))
    }
    onReload()
  }

  const unavailableFeeds = (list ?? []).filter((feed) => feed.availability.state === 'unavailable')

  const retryUnavailable = () => {
    if (retryingAll || unavailableFeeds.length === 0) return
    setNotice('')
    startRetryingAll(async () => {
      let answered = 0
      for (const feed of unavailableFeeds) {
        try {
          await refreshFeed(feed.feedId)
          answered += 1
        } catch {}
      }
      setNotice(
        answered === 0
          ? 'None of the unavailable feeds responded.'
          : answered === unavailableFeeds.length
            ? unavailableFeeds.length === 1
              ? '1 feed responded.'
              : `All ${unavailableFeeds.length.toLocaleString('en-GB')} feeds responded.`
            : `${answered.toLocaleString('en-GB')} of ${unavailableFeeds.length.toLocaleString('en-GB')} feeds responded.`,
      )
      onReload()
    })
  }

  const importFile = (file: File) => {
    if (importing) return
    setNotice('')
    startImporting(async () => {
      try {
        const report = await importOpml(await file.text())
        setNotice(importNote(report))
        setRound(0)
        onReload()
      } catch (cause) {
        setNotice(importFailure(cause))
      }
    })
  }

  const tiers = RHYTHMS.flatMap((rhythm) => {
    const members = (list ?? [])
      .filter((feed) => rhythmOf(feed.cadence) === rhythm)
      .toSorted((left, right) => left.title.localeCompare(right.title))
    return members.length > 0 ? [{ rhythm, members }] : []
  })

  const empty = list !== undefined && list.length === 0
  const showAddForm = empty || adding

  return (
    <div>
      <ActionCell
        name="Feeds"
        note={list && list.length > 0 ? counted(list.length, 'feed') : undefined}
        actions={[
          {
            kind: 'action',
            label: 'Add feed',
            shortLabel: 'Add',
            icon: 'plus',
            closes: true,
            onPress: () => setAdding(true),
          },
          {
            kind: 'file',
            label: importing ? 'Importing' : 'Import OPML',
            shortLabel: importing ? 'Importing' : 'Import',
            icon: 'upload',
            accept: '.opml,.xml,text/x-opml,text/xml,application/xml',
            busy: importing,
            closes: true,
            onFile: importFile,
          },
          ...(unavailableFeeds.length > 0
            ? [
                {
                  kind: 'action' as const,
                  label: retryingAll ? 'Retrying' : 'Retry unavailable',
                  shortLabel: retryingAll ? 'Retrying' : 'Retry',
                  icon: 'retry' as const,
                  busy: retryingAll,
                  onPress: retryUnavailable,
                },
              ]
            : []),
        ]}
      />
      {list === undefined && failure ? (
        <Ledger>
          <LedgerRow label={<h1 className="visually-hidden">Feeds</h1>}>
            <LoadFailure subject="Feeds" kind={failure} onRetry={onReload} />
          </LedgerRow>
        </Ledger>
      ) : list === undefined ? (
        <>
          <h1 className="visually-hidden">Feeds</h1>
          <Skeleton shape="rows" of="feeds" label="Loading Feeds" />
        </>
      ) : empty ? (
        <Ledger>
          <LedgerRow label={<h1 className="visually-hidden">Feeds</h1>}>No feeds yet.</LedgerRow>
          <AddFeedRows onSubscribed={({ subscription }) => onSubscribed(subscription.feedId)} />
        </Ledger>
      ) : (
        <>
          <h1 className="visually-hidden">Feeds</h1>
          {showAddForm ? (
            <Ledger>
              <AddFeedRows
                onSubscribed={({ subscription }) => onSubscribed(subscription.feedId)}
                onCancel={() => setAdding(false)}
              />
            </Ledger>
          ) : null}
        </>
      )}
      <Notice aria-live="polite">
        {list && failure && !asking ? <LoadFailure subject="Feeds" kind={failure} onRetry={onReload} /> : notice}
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
  if (availability.state === 'unchecked') return <span className="x-feed-status x-grey">Not checked yet</span>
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

function importNote({ added, alreadySubscribed, unusable }: OpmlImportReport): string {
  if (added === 0 && alreadySubscribed === 0 && unusable.length === 0) return 'No feeds found in that file.'
  const parts = [`Added ${counted(added, 'feed')}`]
  if (alreadySubscribed > 0) parts.push(`${alreadySubscribed.toLocaleString('en-GB')} already subscribed`)
  if (unusable.length > 0) parts.push(`${unusable.length.toLocaleString('en-GB')} skipped`)
  return `${parts.join(', ')}.`
}
