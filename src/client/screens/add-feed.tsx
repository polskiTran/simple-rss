import { useId } from 'react'
import type { CreateSubscriptionResponse, FeedPreview } from '../../shared/api.js'
import { RHYTHM_LABELS, rhythmOf } from '../../shared/rhythm.js'
import { ago } from '../day-names.js'
import { useFeedLookup } from '../feed-lookup.js'
import { Action, ActionRow, LedgerRow, Options, TextField } from '../ui/index.js'

const PREVIEW_TITLES = 4

export function AddFeedRows({
  onSubscribed,
  onCancel,
}: {
  onSubscribed(created: CreateSubscriptionResponse): void
  onCancel?: () => void
}) {
  const adding = useFeedLookup({ active: true, onSubscribed })
  const { lookup, answer, failure } = adding
  const addressId = useId()

  return (
    <LedgerRow
      label={<label htmlFor={addressId}>Add a Feed</label>}
      actions={
        onCancel ? (
          <ActionRow>
            <Action look="tonal" disabled={adding.subscribing} onClick={onCancel}>
              Cancel
            </Action>
          </ActionRow>
        ) : undefined
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          adding.proceed()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && onCancel && !adding.subscribing) onCancel()
        }}
      >
        <TextField
          id={addressId}
          type="text"
          inputMode="url"
          placeholder="Site or Feed address"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          autoFocus
          readOnly={adding.subscribing}
          value={adding.address}
          onChange={(event) => adding.changeAddress(event.target.value)}
        />
      </form>
      <div className="x-add" aria-live="polite">
        {lookup.kind === 'reading' ? <p className="x-grey">Reading {lookup.host}</p> : null}
        {adding.refusal ? <p>{adding.refusal}</p> : null}
        {failure?.retry ? (
          <Action look="tonal" onClick={adding.proceed}>
            Retry
          </Action>
        ) : null}
        {answer ? (
          <>
            {answer.feeds.length > 1 ? (
              <Options
                label={`Feeds named by ${answer.host}`}
                look="lines"
                options={answer.feeds.map((feed) => ({ value: feed.feedUrl, label: feed.title }))}
                value={answer.chosen.feedUrl}
                onChange={(feedUrl) => {
                  const feed = answer.feeds.find((offered) => offered.feedUrl === feedUrl)
                  if (feed) adding.choose(feed)
                }}
              />
            ) : null}
            <Preview feed={answer.chosen} named={answer.feeds.length === 1} />
            <Action
              look="filled"
              busy={adding.subscribing}
              disabled={answer.chosen.subscribed}
              onClick={adding.proceed}
            >
              {answer.chosen.subscribed
                ? 'Already among your Subscriptions'
                : adding.subscribing
                  ? 'Subscribing'
                  : `Subscribe to ${answer.chosen.title}`}
            </Action>
          </>
        ) : null}
      </div>
    </LedgerRow>
  )
}

function Preview({ feed, named }: { readonly feed: FeedPreview; readonly named: boolean }) {
  return (
    <div className="x-add-preview">
      {named ? <p className="x-add-name">{feed.title}</p> : null}
      <p className="x-grey">
        {RHYTHM_LABELS[rhythmOf(feed.cadence)]},{' '}
        {feed.lastItemDate === null ? 'no Feed Items yet' : `last Feed Item ${ago(feed.lastItemDate, feed.today)}`}
      </p>
      {feed.items.slice(0, PREVIEW_TITLES).map(({ title }, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the newest titles in Feed order; two may share a title, and the list never reorders while shown.
        <p key={index} className="x-grey">
          {title}
        </p>
      ))}
    </div>
  )
}
