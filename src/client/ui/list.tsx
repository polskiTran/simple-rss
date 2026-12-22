import { Button } from '@base-ui/react/button'
import type { ReactNode, Ref } from 'react'
import type { SubscriptionSummary } from '../../shared/api.js'
import { rhythmOf } from '../../shared/rhythm.js'
import type { OlderState } from '../use-resource.js'
import { Action } from './action.js'
import { FeedLink, TitleLink } from './links.js'
import { ModelText } from './model-text.js'
import { SaveButton, useSaveToggle } from './save.js'

export interface ListedItem {
  readonly feedItemId: number
  readonly title: string
  readonly saved: boolean
  readonly displayTime: string | null
}

export function Row({
  ref,
  className,
  saved = false,
  unsaved = false,
  main,
  feed,
  end,
}: {
  readonly ref?: Ref<HTMLDivElement>
  readonly className?: string
  readonly saved?: boolean
  readonly unsaved?: boolean
  readonly main: ReactNode
  readonly feed?: ReactNode
  readonly end?: ReactNode
}) {
  return (
    <div
      ref={ref}
      className={className ? `x-row ${className}` : 'x-row'}
      data-saved={saved ? '' : undefined}
      data-unsaved={unsaved ? '' : undefined}
    >
      <span className="x-t">{main}</span>
      {feed === undefined ? null : <span className="x-f">{feed}</span>}
      {end === undefined ? null : <span className="x-d">{end}</span>}
    </div>
  )
}

export function ItemRow({
  item,
  title,
  snippet,
  gist,
  feed,
  alsoIn = [],
  time = item.displayTime,
  unsaved = false,
  onOpen,
  onSaved,
}: {
  readonly item: ListedItem
  readonly title?: ReactNode
  readonly snippet?: ReactNode
  readonly gist?: string | null
  readonly feed?: ReactNode
  readonly alsoIn?: readonly string[]
  readonly time?: ReactNode
  readonly unsaved?: boolean
  onOpen(feedItemId: number): void
  onSaved?(feedItemId: number, saved: boolean): void
}) {
  const { shown, toggle } = useSaveToggle({
    feedItemId: item.feedItemId,
    title: item.title,
    saved: item.saved,
    onSaved: (saved) => onSaved?.(item.feedItemId, saved),
  })
  return (
    <Row
      saved={shown}
      unsaved={unsaved}
      main={
        <>
          <TitleLink item={item} onOpen={onOpen}>
            {title ?? item.title}
          </TitleLink>
          {snippet ? <span className="x-search-snippet">{snippet}</span> : null}
          {gist ? (
            <span className="x-gist">
              <span className="visually-hidden">Gist: </span>
              <ModelText>{gist}</ModelText>
            </span>
          ) : null}
        </>
      }
      feed={
        alsoIn.length === 0 ? (
          feed
        ) : (
          <>
            {feed}
            <span className="x-grey x-also-in">, also in {listed(alsoIn)}</span>
          </>
        )
      }
      end={
        <>
          <SaveButton title={item.title} shown={shown} onToggle={toggle} />
          {time ? <span className="x-time">{time}</span> : null}
        </>
      }
    />
  )
}

const NAMES = new Intl.ListFormat('en-GB', { type: 'conjunction' })

function listed(names: readonly string[]): ReactNode {
  return NAMES.formatToParts(names).map(({ type, value }, index) =>
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed list, where two Feeds can share a title
    type === 'element' ? <bdi key={index}>{value}</bdi> : value,
  )
}

export function FeedRow({
  feed,
  onOpen,
  children,
}: {
  readonly feed: Pick<SubscriptionSummary, 'feedId' | 'title' | 'domain' | 'cadence'>
  onOpen(feedId: number): void
  readonly children?: ReactNode
}) {
  return (
    <Row
      main={
        <>
          <FeedLink feedId={feed.feedId} title={feed.title} rhythm={rhythmOf(feed.cadence)} onOpen={onOpen} />
          {children}
        </>
      }
      feed={<span className="x-grey">{feed.domain}</span>}
      end={feed.cadence.reduce((sum, count) => sum + count, 0).toLocaleString('en-GB')}
    />
  )
}

export function FoldToggle({
  open,
  count,
  feedTitle,
  latest,
  onToggle,
}: {
  readonly open: boolean
  readonly count: string
  readonly feedTitle: string
  readonly latest?: string
  onToggle(): void
}) {
  return (
    <Button
      className="x-fold-toggle"
      aria-expanded={open}
      aria-label={`${open ? `Fold ${count}` : count} from ${feedTitle}`}
      onClick={onToggle}
    >
      <span className={open ? undefined : 'x-fold-word'}>{count}</span>
      {open ? (
        <span key="fold" className="x-fold-hint x-fold-word">
          Fold
        </span>
      ) : latest === undefined ? null : (
        <span key="latest" className="x-fold-hint">
          {latest}
        </span>
      )}
    </Button>
  )
}

export function Legend({
  label,
  title,
  feed,
  time,
  lane,
}: {
  readonly label: string
  readonly title: ReactNode
  readonly feed?: string | undefined
  readonly time: string
  readonly lane?: string | undefined
}) {
  return (
    <div
      className="x-legend x-grid"
      data-plain={feed === undefined ? '' : undefined}
      data-lane={lane === undefined ? undefined : ''}
      aria-hidden="true"
    >
      <span className="x-c-label">{label}</span>
      <span className="x-legend-title">{title}</span>
      {feed === undefined ? null : <span className="x-legend-feed">{feed}</span>}
      <span className="x-legend-time">{time}</span>
      {lane === undefined ? null : <span className="x-legend-lane">{lane}</span>}
    </div>
  )
}

export function OlderDays<Cursor extends string>({
  nextFrom,
  older,
  noun = 'days',
  onMore,
}: {
  readonly nextFrom: Cursor | null
  readonly older: OlderState
  readonly noun?: string
  onMore(from: Cursor): void
}) {
  if (nextFrom === null) return null
  return (
    <div className="x-grid x-older">
      <div className="x-c-main">
        <Action busy={older === 'loading'} onClick={() => onMore(nextFrom)}>
          {older === 'loading'
            ? `Loading older ${noun}`
            : older === 'failed'
              ? `Retry older ${noun}`
              : `Show older ${noun}`}
        </Action>
        <span className="x-grey" role="status">
          {older === 'failed' ? ` Older ${noun} are out of reach.` : ''}
        </span>
      </div>
    </div>
  )
}
