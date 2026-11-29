import type { ComponentProps, ReactNode } from 'react'
import type { Rhythm } from '../../shared/rhythm.js'
import { feedPath, type Origin, readerPath } from '../routing.js'

type RoutedLinkProps = Omit<ComponentProps<'a'>, 'href' | 'onClick'> & {
  readonly href: string
  onNavigate(): void
}

export function RoutedLink({ href, onNavigate, ...anchor }: RoutedLinkProps) {
  return (
    <a
      {...anchor}
      href={href}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        ) {
          return
        }
        event.preventDefault()
        onNavigate()
      }}
    />
  )
}

export function FeedLink({
  feedId,
  title,
  rhythm,
  onOpen,
}: {
  readonly feedId: number
  readonly title: string
  readonly rhythm: Rhythm
  onOpen(feedId: number): void
}) {
  return (
    <RoutedLink
      className="x-feed"
      data-rhythm={rhythm}
      dir="auto"
      href={feedPath(feedId)}
      onNavigate={() => onOpen(feedId)}
    >
      {title}
    </RoutedLink>
  )
}

export function TitleLink({
  item,
  onOpen,
  children = item.title,
}: {
  readonly item: { readonly feedItemId: number; readonly title: string }
  onOpen(feedItemId: number): void
  readonly children?: ReactNode
}) {
  return (
    <RoutedLink className="x-title" href={readerPath(item.feedItemId)} onNavigate={() => onOpen(item.feedItemId)}>
      {children}
    </RoutedLink>
  )
}

export function BackLink({ origin, onBack }: { readonly origin: Origin; onBack(origin: Origin): void }) {
  return (
    <RoutedLink className="x-grey x-link x-back" href={origin.path} onNavigate={() => onBack(origin)}>
      {origin.label ?? 'Back'}
    </RoutedLink>
  )
}

export function ExternalLink({
  href,
  tone = 'ink',
  children,
}: {
  readonly href: string
  readonly tone?: 'ink' | 'grey'
  readonly children: ReactNode
}) {
  return (
    <a className={tone === 'grey' ? 'x-grey x-link' : 'x-link'} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}
