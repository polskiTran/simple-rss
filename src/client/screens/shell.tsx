import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import type { AuthStatus } from '../../shared/api.js'
import { rhythmOf } from '../../shared/rhythm.js'
import { type FailureKind, fetchSubscriptions } from '../api.js'
import { useArrival } from '../arrival.js'
import { holdsKeys } from '../editable.js'
import {
  locationAt,
  type Navigation,
  originOf,
  ROUTE_LABELS,
  type Route,
  scopeOf,
  sectionOf,
  sectionPath,
} from '../routing.js'
import { SEARCH_SCOPE_COPY } from '../search-scope.js'
import {
  Action,
  ActionCellHost,
  Notice,
  RoutedLink,
  SaveReports,
  SubscriptionsContext,
  TextField,
} from '../ui/index.js'
import { useResource, valueInView } from '../use-resource.js'
import { DigestScreen } from './digest-screen.js'
import { FeedScreen } from './feed-screen.js'
import { FeedsScreen } from './feeds-screen.js'
import { type HeldStories, withEntrySaved } from './held-stories.js'
import { LibraryScreen } from './library-screen.js'
import { type ReaderGlimpse, ReaderScreen, useArticleMarkdownOnIntent } from './reader-screen.js'
import { SearchScreen } from './search-screen.js'
import { SettingsScreen } from './settings-screen.js'

interface ShellProps {
  readonly navigation: Navigation
  onAccessChanged(status: AuthStatus): void
}

export function Shell({ navigation, onAccessChanged }: ShellProps) {
  const [subscriptions, { retry: reloadSubscriptions }] = useResource('subscriptions', fetchSubscriptions)
  const latest = valueInView(subscriptions)?.subscriptions
  const [known, setKnown] = useState(latest)
  if (latest !== undefined && latest !== known) setKnown(latest)
  const list = latest ?? known
  const settled = subscriptions.kind !== 'loading' || list !== undefined
  const rhythms = useMemo(
    () => (settled ? new Map((list ?? []).map((feed) => [feed.feedId, rhythmOf(feed.cadence)])) : undefined),
    [list, settled],
  )

  useArticleMarkdownOnIntent()

  const page = useRef<HTMLElement>(null)
  useArrival(navigation.arrival, page)
  const [saveFailure, setSaveFailure] = useState<string>()
  const [heldStories, holdStories] = useState<HeldStories>()
  const saveReports = useMemo(
    () => ({
      onFailure: setSaveFailure,
      onSaved: (feedItemId: number, saved: boolean) =>
        holdStories((held) => held && withEntrySaved(held, feedItemId, saved)),
    }),
    [],
  )

  const [glimpse, setGlimpse] = useState<ReaderGlimpse>()
  const listFailure =
    subscriptions.kind === 'unavailable' || subscriptions.kind === 'unreachable' ? subscriptions.kind : undefined
  const screen = screenFor(navigation, glimpse, heldStories, listFailure, {
    onSubscriptionsChanged: reloadSubscriptions,
    onAccessChanged,
    onGlimpse: setGlimpse,
    onHoldStories: holdStories,
  })

  return (
    <SubscriptionsContext value={{ list, rhythms }}>
      <SaveReports value={saveReports}>
        <div className="x x-page">
          <TopBar navigation={navigation} />
          <main ref={page}>
            <Notice sticky role="status">
              {saveFailure ? (
                <span key={saveFailure}>
                  {saveFailure} <Action onClick={() => setSaveFailure(undefined)}>Dismiss</Action>
                </span>
              ) : null}
            </Notice>
            {screen}
          </main>
          <ActionCellHost />
        </div>
      </SaveReports>
    </SubscriptionsContext>
  )
}

interface ShellActions {
  onSubscriptionsChanged(): void
  onAccessChanged(status: AuthStatus): void
  onGlimpse(glimpse: ReaderGlimpse | undefined): void
  onHoldStories(held: HeldStories | undefined): void
}

function screenFor(
  navigation: Navigation,
  glimpse: ReaderGlimpse | undefined,
  heldStories: HeldStories | undefined,
  listFailure: FailureKind | undefined,
  actions: ShellActions,
): ReactNode {
  const { location } = navigation
  const here = originOf(location)
  const openReader = (feedItemId: number, glimpseOfRow: ReaderGlimpse | undefined, storiesVisit?: number) => {
    actions.onGlimpse(glimpseOfRow)
    navigation.openReader(feedItemId, { ...here, storiesVisit })
  }
  const dropStories = () => actions.onHoldStories(undefined)
  const feedChanged = () => {
    dropStories()
    actions.onSubscriptionsChanged()
  }
  switch (location.screen) {
    case 'digest':
      return (
        <DigestScreen
          start={location.start}
          onStart={navigation.showDigest}
          onOpenItem={openReader}
          onOpenFeed={(feedId) => navigation.openFeed(feedId, here)}
          onShowFeeds={() => navigation.navigate('feeds')}
          held={heldStories}
          storiesActions={{
            onHold: actions.onHoldStories,
            onOpenItem: openReader,
            onOpenFeed: (feedId) => navigation.openFeed(feedId, here),
            onShowSettings: () => navigation.showSettings('stories'),
          }}
        />
      )
    case 'saved':
      return <LibraryScreen onOpenItem={openReader} onOpenFeed={(feedId) => navigation.openFeed(feedId, here)} />
    case 'feeds':
      return (
        <FeedsScreen
          failure={listFailure}
          onOpenFeed={(feedId) => navigation.openFeed(feedId, here)}
          onSubscribed={(feedId) => {
            actions.onSubscriptionsChanged()
            navigation.openFeed(feedId, here)
          }}
          onReload={actions.onSubscriptionsChanged}
        />
      )
    case 'feed':
      return (
        <FeedScreen
          key={location.feedId}
          feedId={location.feedId}
          origin={location.origin}
          onBack={navigation.returnTo}
          onOpenItem={openReader}
          onRenamed={feedChanged}
          onUnsubscribed={() => {
            feedChanged()
            navigation.navigate('feeds')
          }}
        />
      )
    case 'reader':
      return (
        <ReaderScreen
          feedItemId={location.feedItemId}
          glimpse={glimpse}
          origin={location.origin}
          storiesOrder={heldStories?.visit === location.origin.storiesVisit ? heldStories?.stories : undefined}
          onBack={navigation.returnTo}
          onStep={navigation.stepReader}
          onOpenFeed={(feedId) => navigation.openFeed(feedId, here)}
        />
      )
    case 'settings':
      return (
        <SettingsScreen
          page={location.page}
          onPage={navigation.showSettings}
          onAccessChanged={actions.onAccessChanged}
          onReadingChanged={dropStories}
        />
      )
    case 'search':
      return (
        <SearchScreen
          query={location.query}
          scope={location.scope}
          sort={location.sort}
          originScope={location.origin ? scopeOf(locationAt(location.origin.path)) : { kind: 'everywhere' }}
          onScope={navigation.searchIn}
          onSort={navigation.sortSearch}
          onOpenItem={openReader}
          onOpenFeed={(feedId) => navigation.openFeed(feedId, here)}
        />
      )
  }
}

const PLACES = ['digest', 'saved', 'feeds'] as const satisfies readonly Route[]

function TopBar({ navigation }: { readonly navigation: Navigation }) {
  const { location } = navigation
  const section = sectionOf(location)
  const place = (route: Route) => (
    <RoutedLink
      className="x-place"
      href={sectionPath(route)}
      aria-current={section === route ? 'page' : undefined}
      onNavigate={() => navigation.navigate(route)}
    >
      {ROUTE_LABELS[route]}
    </RoutedLink>
  )
  return (
    <header className="x-grid x-top">
      <nav className="x-c-label x-places" aria-label="Navigation">
        {PLACES.map((route) => (
          <span key={route}>{place(route)}</span>
        ))}
      </nav>
      <SearchLine key={originOf(location).path} navigation={navigation} />
      <div className="x-c-end x-top-end">{place('settings')}</div>
    </header>
  )
}

function SearchLine({ navigation }: { readonly navigation: Navigation }) {
  const { location } = navigation
  const [draft, setDraft] = useState(location.screen === 'search' ? location.query : '')
  const field = useRef<HTMLInputElement>(null)
  const { prompt } = SEARCH_SCOPE_COPY[scopeOf(location).kind]

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.isComposing || event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey) return
      if (holdsKeys(event.target)) return
      event.preventDefault()
      field.current?.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])

  return (
    <form
      className="x-c-main"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        if (draft.trim() !== '') navigation.updateSearch(draft)
      }}
    >
      <TextField
        ref={field}
        type="search"
        aria-label={prompt}
        placeholder={prompt}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
    </form>
  )
}
