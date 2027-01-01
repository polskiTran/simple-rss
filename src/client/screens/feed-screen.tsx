import { useEffect, useId, useRef, useState, useTransition } from 'react'
import {
  CADENCE_STRIP_DAYS,
  type DateKey,
  type DigestStart,
  type FeedAvailability,
  type FeedDetail,
  MAX_FEED_DESCRIPTION_LENGTH,
  MAX_FEED_TITLE_LENGTH,
  POLLING_INTERVAL_MINUTES,
  type PollingIntervalMinutes,
  type ReadingSource,
} from '../../shared/api.js'
import { RHYTHM_LABELS, rhythmOf } from '../../shared/rhythm.js'
import {
  ApiError,
  fetchFeedDetail,
  fetchFeedItems,
  refreshFeed,
  unsubscribeFromFeed,
  updateFeedDetails,
  updatePollingInterval,
  updateReadingSource,
} from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { counted, dayOfYear, dayTitle, instantAgo } from '../day-names.js'
import { INTERVALS, retryFailure, unavailableNote } from '../feed-language.js'
import { READING_SOURCE_OPTIONS } from '../reading-source.js'
import type { Origin } from '../routing.js'
import {
  Action,
  ActionCell,
  ActionRow,
  BackLink,
  CadenceGrid,
  Confirmation,
  ExternalLink,
  InlineStatus,
  ItemRow,
  Ledger,
  LedgerRow,
  Legend,
  LoadFailure,
  Notice,
  OlderDays,
  Options,
  Section,
  Skeleton,
  TextArea,
  TextField,
  withSaved,
} from '../ui/index.js'
import { usePagedResource, useResource, valueInView } from '../use-resource.js'
import type { ReaderGlimpse } from './reader-screen.js'

interface FeedScreenProps {
  readonly feedId: number
  readonly origin: Origin
  onBack(origin: Origin): void
  onOpenItem(feedItemId: number, glimpse: ReaderGlimpse): void
  onRenamed(): void
  onUnsubscribed(): void
}

export function FeedScreen({ feedId, origin, onBack, onOpenItem, onRenamed, onUnsubscribed }: FeedScreenProps) {
  const [state, { retry, set }] = useResource(String(feedId), (signal) => fetchFeedDetail(feedId, signal), {
    dropOnNewKey: true,
  })
  const detail = valueInView(state)
  useScreenTitle(detail?.title)
  const [itemsState, pages] = usePagedResource(
    String(feedId),
    (start: DigestStart | undefined, signal) => fetchFeedItems(feedId, start ?? {}, signal),
    (shown, page) => ({ ...shown, items: [...shown.items, ...page.items], nextFrom: page.nextFrom }),
    { dropOnNewKey: true },
  )
  const items = valueInView(itemsState)
  const [notice, setNotice] = useState('')
  const [refreshing, startRefresh] = useTransition()
  const [copiedUrl, setCopiedUrl] = useState(false)
  const copyTimer = useRef<number>(undefined)
  const [wanted, setWanted] = useState<DateKey>()
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [unsubscribing, startUnsubscribing] = useTransition()

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  useEffect(() => {
    if (wanted === undefined || pages.older === 'loading' || pages.older === 'failed') return
    bringDay(wanted)
    setWanted(undefined)
  }, [wanted, pages.older, items])

  if (!detail) {
    const missing =
      (state.kind === 'unavailable' || state.kind === 'unreachable') &&
      state.error instanceof ApiError &&
      state.error.status === 404
    if (state.kind === 'loading') {
      return (
        <div>
          <Ledger>
            <div className="x-feed-group x-feed-identity">
              <LedgerRow label={<BackLink origin={origin} onBack={onBack} />}>
                <div className="x-feed-head">
                  <Skeleton shape="label" of="feed" label="Loading the Feed" />
                  <Skeleton shape="label" of="site" />
                </div>
              </LedgerRow>
              <LedgerRow label="">
                <Skeleton shape="text" lines={1} />
              </LedgerRow>
              <LedgerRow label="">
                <div className="x-feed-meta">
                  <Skeleton shape="label" of="rhythm" />
                  <Skeleton shape="label" of="activity" />
                  <Skeleton shape="label" of="availability" />
                  <Skeleton shape="label" of="subscribed" />
                </div>
              </LedgerRow>
            </div>
            <div className="x-feed-group">
              <LedgerRow label={<Skeleton shape="label" of="cadence" />} end={<Skeleton shape="label" of="weeks" />}>
                <Skeleton shape="cadence" />
              </LedgerRow>
            </div>
            <div className="x-feed-group">
              <Notice />
            </div>
          </Ledger>
          <FeedItemsWaiting />
        </div>
      )
    }
    return (
      <div>
        <Ledger>
          <LedgerRow label={<BackLink origin={origin} onBack={onBack} />}>
            <h1 className="visually-hidden">Feed</h1>{' '}
            {missing ? (
              'That Feed isn’t among your Subscriptions.'
            ) : state.kind === 'unavailable' || state.kind === 'unreachable' ? (
              <LoadFailure subject="The Feed" kind={state.kind} onRetry={retry} />
            ) : null}
          </LedgerRow>
        </Ledger>
      </div>
    )
  }

  const showDay = (date: DateKey) => {
    if (document.getElementById(dayAnchor(date)) || !items?.nextFrom) {
      bringDay(date)
      return
    }
    setWanted(date)
    pages.loadMore({ from: items.nextFrom, through: date })
  }

  const copyFeedUrl = () => {
    void navigator.clipboard?.writeText(detail.resolvedUrl).then(() => {
      setCopiedUrl(true)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopiedUrl(false), 2_000)
    })
  }

  const refresh = () => {
    if (refreshing) return
    setNotice('')
    startRefresh(async () => {
      try {
        const { observedItems } = await refreshFeed(feedId)
        setNotice(`Refreshed. The Feed shows ${counted(observedItems, 'Feed Item')}.`)
      } catch (error) {
        setNotice(retryFailure(error))
      }
      retry()
      pages.retry()
    })
  }

  const unsubscribe = () => {
    if (unsubscribing) return
    startUnsubscribing(async () => {
      try {
        await unsubscribeFromFeed(feedId)
        onUnsubscribed()
      } catch {
        setConfirming(false)
        setNotice('The Feed couldn’t be unsubscribed. Try again in a moment.')
      }
    })
  }

  const recent = detail.cadence.slice(-CADENCE_STRIP_DAYS).map(({ count }) => count)
  const rhythm = rhythmOf(recent)
  const today = detail.cadence.at(-1)?.date ?? detail.subscribedDate
  const days = items ? Map.groupBy(items.items, (item) => item.date) : undefined
  const recentCount = recent.reduce((sum, count) => sum + count, 0)
  const activeDays = recent.filter((count) => count > 0).length

  return (
    <div data-rhythm={rhythm}>
      <ActionCell
        name="Feed"
        actions={[
          {
            kind: 'action',
            label: refreshing ? 'Refreshing' : 'Refresh now',
            shortLabel: refreshing ? 'Checking' : 'Refresh',
            icon: 'refresh',
            busy: refreshing,
            onPress: refresh,
          },
          {
            kind: 'action',
            label: copiedUrl ? 'Copied' : 'Copy feed URL',
            shortLabel: copiedUrl ? 'Copied' : 'Feed URL',
            icon: 'link',
            doneIcon: 'check',
            done: copiedUrl,
            onPress: copyFeedUrl,
          },
          {
            kind: 'action',
            label: 'Edit',
            shortLabel: 'Edit',
            icon: 'edit',
            closes: true,
            onPress: () => setEditing(true),
          },
          {
            kind: 'action',
            label: 'Unsubscribe',
            shortLabel: 'Leave',
            icon: 'unsubscribe',
            closes: true,
            destructive: true,
            onPress: () => setConfirming(true),
          },
        ]}
      />
      <span className="visually-hidden" role="status">
        {copiedUrl ? 'Feed URL copied.' : ''}
      </span>
      <Ledger>
        <div className="x-feed-group x-feed-identity">
          {editing ? (
            <IdentityForm
              detail={detail}
              onSaved={(details) => {
                set((current) => ({ ...current, ...details }))
                onRenamed()
              }}
              onDone={() => setEditing(false)}
            />
          ) : (
            <>
              <LedgerRow label={<BackLink origin={origin} onBack={onBack} />}>
                <div className="x-feed-head">
                  <h1 className="x-tinted">{detail.title}</h1>
                  {detail.homePageUrl ? (
                    <ExternalLink tone="grey" href={detail.homePageUrl}>
                      {detail.domain}
                    </ExternalLink>
                  ) : null}
                </div>
              </LedgerRow>
              {detail.description ? (
                <LedgerRow label="">
                  <p className="x-grey">{detail.description}</p>
                </LedgerRow>
              ) : null}
            </>
          )}
          <LedgerRow label="">
            <div className="x-feed-meta">
              <span className="x-tinted">{RHYTHM_LABELS[rhythm]}</span>
              <span className="x-grey">
                {counted(recentCount, 'Feed Item')} across {activeDays} of the last 30 days
              </span>
              <span className={detail.availability.state === 'unavailable' ? undefined : 'x-grey'}>
                {availabilitySummary(detail.availability)}
              </span>
              <span className="x-grey">Subscribed {dayOfYear(detail.subscribedDate, today)}</span>
            </div>
          </LedgerRow>
        </div>

        <div className="x-feed-group">
          <LedgerRow label="Cadence" end="26 weeks">
            <CadenceGrid feedTitle={detail.title} cadence={detail.cadence} onPickDay={showDay} />
          </LedgerRow>
        </div>

        <div className="x-feed-group">
          {confirming ? (
            <Confirmation
              consequence="Its Feed Items leave the Digest. Saved ones stay in the Library."
              busy={unsubscribing}
              onConfirm={unsubscribe}
              onCancel={() => setConfirming(false)}
            >
              {unsubscribing ? 'Unsubscribing' : `Unsubscribe from ${detail.title}`}
            </Confirmation>
          ) : null}
          <Notice aria-live="polite">{notice}</Notice>
        </div>
      </Ledger>

      {days === undefined ? (
        itemsState.kind === 'loading' ? (
          <FeedItemsWaiting />
        ) : itemsState.kind === 'loaded' ? null : (
          <Notice grey>
            <LoadFailure subject="The Feed Items" kind={itemsState.kind} onRetry={pages.retry} />
          </Notice>
        )
      ) : days.size === 0 ? (
        <Notice grey>Nothing retained from this Feed yet.</Notice>
      ) : (
        <div className="x-plain x-feed-items x-lands">
          {[...days].map(([date, dayItems]) => (
            <Section key={date} id={dayAnchor(date)} label={dayTitle(date, today)}>
              {dayItems.map((item) => (
                <ItemRow
                  key={item.feedItemId}
                  item={item}
                  onOpen={() => onOpenItem(item.feedItemId, { ...item, feedId, feedTitle: detail.title, today })}
                  onSaved={(feedItemId, saved) =>
                    pages.set((current) => ({ ...current, items: withSaved(current.items, feedItemId, saved) }))
                  }
                />
              ))}
            </Section>
          ))}
          <OlderDays
            nextFrom={items?.nextFrom ?? null}
            older={pages.older}
            onMore={(from) => pages.loadMore({ from })}
          />
        </div>
      )}

      {days && days.size > 0 ? <Legend label="Day" title="Title" time="Time" /> : null}
    </div>
  )
}

function IdentityForm({
  detail,
  onSaved,
  onDone,
}: {
  readonly detail: FeedDetail
  onSaved(details: Partial<FeedDetail>): void
  onDone(): void
}) {
  const id = useId()
  const [title, setTitle] = useState(detail.customTitle ?? '')
  const [description, setDescription] = useState(detail.customDescription ?? '')
  const [polling, setPolling] = useState<PollingIntervalMinutes>(detail.schedule.pollingIntervalMinutes)
  const [readingSource, setReadingSource] = useState<ReadingSource>(detail.readingSource)
  const [saving, startSaving] = useTransition()
  const [failure, setFailure] = useState('')
  const detailsChanged =
    overrideOf(title) !== detail.customTitle || overrideOf(description) !== detail.customDescription
  const pollingChanged = polling !== detail.schedule.pollingIntervalMinutes
  const sourceChanged = readingSource !== detail.readingSource
  const changed = detailsChanged || pollingChanged || sourceChanged

  const save = () => {
    if (saving) return
    setFailure('')
    startSaving(async () => {
      try {
        let updated: Partial<FeedDetail> = {}
        if (detailsChanged) {
          updated = {
            ...updated,
            ...(await updateFeedDetails(detail.feedId, {
              customTitle: overrideOf(title),
              customDescription: overrideOf(description),
            })),
          }
        }
        if (pollingChanged) {
          updated = { ...updated, ...(await intervalOf(detail.feedId, polling)) }
        }
        if (sourceChanged) {
          updated = { ...updated, ...(await updateReadingSource(detail.feedId, readingSource)) }
        }
        onSaved(updated)
        onDone()
      } catch {
        setFailure('The changes couldn’t be saved.')
      }
    })
  }

  return (
    <form
      aria-label="Edit Feed settings"
      onSubmit={(event) => {
        event.preventDefault()
        if (changed) save()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) onDone()
      }}
    >
      <h1 className="visually-hidden">{detail.title}</h1>
      <LedgerRow label={<label htmlFor={`${id}-name`}>Name</label>}>
        <TextField
          id={`${id}-name`}
          value={title}
          placeholder={detail.reportedTitle}
          maxLength={MAX_FEED_TITLE_LENGTH}
          autoComplete="off"
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
        />
      </LedgerRow>
      <LedgerRow label={<label htmlFor={`${id}-description`}>Description</label>}>
        <TextArea
          id={`${id}-description`}
          rows={1}
          value={description}
          placeholder={detail.reportedDescription ?? undefined}
          maxLength={MAX_FEED_DESCRIPTION_LENGTH}
          onChange={(event) => setDescription(event.target.value)}
        />
      </LedgerRow>
      <LedgerRow label="Polling interval">
        <Options
          label="Polling interval"
          look="words"
          options={POLLING_INTERVAL_MINUTES.map((minutes) => ({ value: String(minutes), label: INTERVALS[minutes] }))}
          value={String(polling)}
          onChange={(chosen) => {
            const minutes = POLLING_INTERVAL_MINUTES.find((offered) => String(offered) === chosen)
            if (minutes !== undefined) setPolling(minutes)
          }}
        />
      </LedgerRow>
      <LedgerRow
        label="Reading Source"
        actions={
          <ActionRow>
            <Action look="filled" type="submit" busy={saving} disabled={!changed}>
              {saving ? 'Saving' : 'Save changes'}
            </Action>
            <Action look="tonal" disabled={saving} onClick={onDone}>
              Cancel
            </Action>
          </ActionRow>
        }
      >
        <Options
          label="Reading Source"
          look="words"
          options={READING_SOURCE_OPTIONS}
          value={readingSource}
          onChange={setReadingSource}
        />
        <InlineStatus message={failure} />
      </LedgerRow>
    </form>
  )
}

function overrideOf(draft: string): string | null {
  const trimmed = draft.trim()
  return trimmed === '' ? null : trimmed
}

function availabilitySummary(availability: FeedAvailability): string {
  switch (availability.state) {
    case 'available':
      return availability.lastCheckedAt
        ? `Available · checked ${instantAgo(availability.lastCheckedAt).toLowerCase()}`
        : 'Available'
    case 'unchecked':
      return 'Not checked yet'
    case 'unavailable':
      return unavailableNote(availability)
  }
}

async function intervalOf(feedId: number, minutes: PollingIntervalMinutes): Promise<Partial<FeedDetail>> {
  return { schedule: await updatePollingInterval(feedId, minutes) }
}

function bringDay(date: string) {
  const section = document.getElementById(dayAnchor(date))?.closest('section')
  if (!section) return
  section.tabIndex = -1
  section.scrollIntoView({ block: 'start' })
  section.focus({ preventScroll: true })
}

function dayAnchor(date: string): string {
  return `feed-day-${date}`
}

function FeedItemsWaiting() {
  return (
    <div className="x-plain x-feed-items">
      <Skeleton shape="rows" label="Loading the Feed Items" plain />
    </div>
  )
}
