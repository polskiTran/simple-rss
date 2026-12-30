import { lazy, type ReactNode, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  type DigestStart,
  type FeedContent,
  type ReaderArticle,
  type ReaderDeadlineStage,
  type ReaderItem,
  type ReadingSource,
  type Stories,
  utcDayKey,
} from '../../shared/api.js'
import { agentCopy } from '../agent-copy.js'
import { fetchDigest, fetchReaderItem } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { dayTitle, entryTime } from '../day-names.js'
import { holdsKeys } from '../editable.js'
import { articleFailure, fetchArticleThroughDeadlines, STAGE_NOTES } from '../reader-article.js'
import { READING_SOURCE_LABELS, READING_SOURCE_OPTIONS, resolvedReadingSource } from '../reading-source.js'
import { locationAt, type Origin, readerPath } from '../routing.js'
import { storedChoice, useStoredChoice } from '../stored-choice.js'
import {
  Action,
  ActionCell,
  BackLink,
  type CellAction,
  cellChoice,
  FeedLink,
  LinkAction,
  LoadFailure,
  RoutedLink,
  Skeleton,
  useRhythmOf,
  usePhone,
  useSaveToggle,
} from '../ui/index.js'
import { useResource, valueInView } from '../use-resource.js'
import { queueAround } from './firehose.js'
import { entriesOf } from './held-stories.js'

let articleMarkdown: typeof import('../components/article-markdown.js') | undefined

async function loadArticleMarkdown() {
  articleMarkdown ??= await import('../components/article-markdown.js')
  return articleMarkdown
}

const INTENT_TO_READ = ['pointerover', 'focusin', 'pointerdown'] as const

export function useArticleMarkdownOnIntent() {
  useEffect(() => {
    const intent = new AbortController()
    const read = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || locationAt(link.pathname).screen !== 'reader') return
      intent.abort()
      void loadArticleMarkdown()
    }
    for (const type of INTENT_TO_READ) document.addEventListener(type, read, { signal: intent.signal, passive: true })
    return () => intent.abort()
  }, [])
}

const ArticleMarkdown = lazy(async () => ({
  default: (await loadArticleMarkdown()).ArticleMarkdown,
}))

function ArticleBody({ markdown }: { readonly markdown: string }) {
  if (articleMarkdown) {
    return (
      <div className="x-reader-body">
        <articleMarkdown.ArticleMarkdown markdown={markdown} />
      </div>
    )
  }
  return (
    <Suspense fallback={<ArticleWaiting label="Loading the article" />}>
      <div className="x-reader-body">
        <ArticleMarkdown markdown={markdown} />
      </div>
    </Suspense>
  )
}

function ArticleWaiting({ label }: { readonly label?: string }) {
  return (
    <div className="x-reader-body-waiting">
      <Skeleton shape="text" lines={6} label={label} />
      <Skeleton shape="text" lines={4} />
    </div>
  )
}

const TEXT_SIZE = storedChoice('text-size', ['medium', 'small', 'large'])
const TEXT_SIZE_LABELS = { small: 'Small', medium: 'Medium', large: 'Large' } as const satisfies Record<
  (typeof TEXT_SIZE.options)[number],
  string
>

const TEXT_SIZE_ICONS = {
  small: 'text-small',
  medium: 'text-medium',
  large: 'text-large',
} as const satisfies Record<(typeof TEXT_SIZE.options)[number], 'text-small' | 'text-medium' | 'text-large'>

const READING_SOURCE_SHORT = {
  'original-webpage': 'Webpage',
  'feed-content': 'Feed',
} as const satisfies Record<ReadingSource, string>

const READING_SOURCE_ICONS = {
  'original-webpage': 'source-web',
  'feed-content': 'source-feed',
} as const satisfies Record<ReadingSource, 'source-web' | 'source-feed'>

const TEXT_SIZES = ['small', 'medium', 'large'] as const satisfies readonly (typeof TEXT_SIZE.options)[number][]

const COPY_RESET_MS = 2_000

export type ReaderGlimpse = Pick<
  ReaderItem,
  | 'feedItemId'
  | 'title'
  | 'feedId'
  | 'feedTitle'
  | 'date'
  | 'today'
  | 'displayTime'
  | 'summary'
  | 'summaryRepeatsFeedContent'
>

type Entering = 'whole' | 'body'

interface ReaderScreenProps {
  readonly feedItemId: number
  readonly glimpse?: ReaderGlimpse | undefined
  readonly storiesOrder?: Stories | undefined
  readonly origin: Origin
  onBack(origin: Origin): void
  onStep(feedItemId: number): void
  onOpenFeed(feedId: number): void
}

export function ReaderScreen({
  feedItemId,
  glimpse,
  storiesOrder,
  origin,
  onBack,
  onStep,
  onOpenFeed,
}: ReaderScreenProps) {
  useEffect(() => {
    void loadArticleMarkdown()
  }, [])
  const textSize = useStoredChoice(TEXT_SIZE)
  const [state, { retry, set }] = useResource(String(feedItemId), (signal) => fetchReaderItem(feedItemId, signal))
  const item = valueInView(state)
  const glimpsed = glimpse?.feedItemId === feedItemId ? glimpse : undefined
  useScreenTitle(state.kind === 'loaded' ? state.value.title : glimpsed?.title)

  if (!item) {
    const failed = state.kind === 'unavailable' || state.kind === 'unreachable'
    if (glimpsed && !failed) {
      return <GlimpsedReader glimpse={glimpsed} origin={origin} onBack={onBack} onOpenFeed={onOpenFeed} />
    }
    return (
      <div className="x-reader x-grid" aria-busy={!failed} data-text={textSize}>
        <div className="x-reader-label">
          <div className="x-reader-group">
            <BackLink origin={origin} onBack={onBack} />
          </div>
          {failed ? null : (
            <div className="x-reader-group">
              <div>
                <Skeleton shape="label" of="feed" />
              </div>
              <div>
                <Skeleton shape="label" of="day" />
              </div>
              <div className="x-reader-held" />
            </div>
          )}
        </div>
        <div className="x-reader-main">
          {failed ? (
            <p>
              <LoadFailure subject="The Feed Item" kind={state.kind} onRetry={retry} />
            </p>
          ) : (
            <>
              <div className="x-reader-title">
                <Skeleton shape="text" lines={2} label="Opening the Feed Item" />
              </div>
              <div className="x-reader-excerpt">
                <Skeleton shape="text" lines={3} />
              </div>
              <ArticleWaiting />
            </>
          )}
        </div>
      </div>
    )
  }

  const reader = {
    item,
    glimpsed: glimpsed !== undefined,
    stepping: state.kind === 'loading' || item.feedItemId !== feedItemId,
    origin,
    onBack,
    onStep,
    onOpenFeed,
    onSaved: (saved: boolean) => set((current) => ({ ...current, saved })),
  }
  return storiesOrder ? <ReaderInStories order={storiesOrder} {...reader} /> : <ReaderInDigest {...reader} />
}

interface PlacedReaderProps extends Omit<ReaderScreenProps, 'feedItemId' | 'glimpse' | 'storiesOrder'> {
  readonly item: ReaderItem
  readonly stepping: boolean
  onSaved(saved: boolean): void
}

interface Neighbours {
  readonly previous: Pick<NextItem, 'feedItemId'> | undefined
  readonly following: NextItem | undefined
}

function ReaderInDigest({ item, ...reader }: PlacedReaderProps & { readonly glimpsed: boolean }) {
  const [digestState] = useResource(`around ${item.date}`, (signal) => fetchDigest(daysAround(item), signal))
  const rhythmOf = useRhythmOf()
  const around = valueInView(digestState)
  const queue = around
    ? queueAround(around.groups, item.feedItemId, (feedId) => rhythmOf(feedId) === 'firehose', 1)
    : undefined
  const nextFromServer = item.nextInDigest ? { ...item.nextInDigest, feedId: undefined } : undefined
  return <ReaderAmong item={item} previous={queue?.previous} following={queue?.next[0] ?? nextFromServer} {...reader} />
}

function ReaderInStories({
  item,
  order,
  ...reader
}: PlacedReaderProps & { readonly glimpsed: boolean; readonly order: Stories }) {
  const entries = entriesOf(order)
  const at = entries.findIndex((entry) => entry.feedItemId === item.feedItemId)
  const next = at === -1 ? undefined : entries[at + 1]
  const following = next && { ...next, displayTime: entryTime(next.date, next.displayTime, item.today) }
  return <ReaderAmong item={item} previous={entries[at - 1]} following={following} {...reader} />
}

function ReaderAmong({ item, glimpsed, ...reader }: PlacedReaderProps & Neighbours & { readonly glimpsed: boolean }) {
  const [entry, setEntry] = useState<number | undefined>(item.feedItemId)
  if (entry !== undefined && entry !== item.feedItemId) setEntry(undefined)
  return (
    <OpenReader
      key={item.feedItemId}
      item={item}
      entering={entry === item.feedItemId ? (glimpsed ? 'body' : 'whole') : undefined}
      {...reader}
    />
  )
}

type Shown =
  | { readonly source: 'feed-content'; readonly content: FeedContent }
  | { readonly source: 'original-webpage'; readonly content: ReaderArticle }

interface NextItem {
  readonly feedItemId: number
  readonly title: string
  readonly feedId: number | undefined
  readonly feedTitle: string
  readonly displayTime: string | null
}

function OpenReader({
  item,
  previous,
  following,
  entering,
  stepping,
  origin,
  onBack,
  onStep,
  onOpenFeed,
  onSaved,
}: PlacedReaderProps & Neighbours & { readonly entering: Entering | undefined }) {
  const rhythmOf = useRhythmOf()
  const textSize = useStoredChoice(TEXT_SIZE)
  const [chosen, setChosen] = useState<ReadingSource>(item.readingSource)
  const save = useSaveToggle({ feedItemId: item.feedItemId, title: item.title, saved: item.saved, onSaved })
  const { copied, copy } = useCopied()
  const source = resolvedReadingSource(chosen, item)
  const [sourceState, { retry: retrySource }] = useResource<Shown, ReaderDeadlineStage>(
    `${item.feedItemId} ${source}`,
    async (signal, report) => {
      if (source === 'feed-content' && item.feedContent) return { source, content: item.feedContent }
      if (!item.link) throw new Error('the Feed Item has no original link')
      return {
        source: 'original-webpage',
        content: await fetchArticleThroughDeadlines(item.feedItemId, signal, report),
      }
    },
  )

  const failed = sourceState.kind === 'unavailable' || sourceState.kind === 'unreachable'
  const loaded = sourceState.kind === 'loaded' && sourceState.value.source === source ? sourceState.value : undefined
  const fallback = (source === 'feed-content' || failed) && item.feedContent ? item.feedContent : undefined
  const shown: Shown | undefined = loaded ?? (fallback ? { source: 'feed-content', content: fallback } : undefined)
  const stage = sourceState.kind === 'loading' ? sourceState.progress : undefined
  const [article, setArticle] = useState<HTMLElement | null>(null)
  const [contentAtOpen] = useState(shown?.content)
  const arrived = shown !== undefined && shown.content !== contentAtOpen
  const excerptIsAll = failed && !shown
  const phone = usePhone()
  const failure = (
    <ReaderFailure>
      {failed && item.link ? (
        <>
          {articleFailure(sourceState.error)} <Action onClick={retrySource}>Retry</Action>
        </>
      ) : null}
    </ReaderFailure>
  )
  const forAgent =
    shown || sourceState.kind !== 'loading'
      ? agentCopy(
          item,
          shown && {
            markdown: shown.content.markdown,
            truncated: shown.source === 'feed-content' && shown.content.truncated,
          },
        )
      : undefined

  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || holdsKeys(event.target)) return
    if (event.key === 'j' && following) onStep(following.feedItemId)
    else if (event.key === 'k' && previous) onStep(previous.feedItemId)
    else if (event.key === 'Escape') onBack(origin)
  })
  useEffect(() => {
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])

  const { discussionUrl, link } = item
  const links: CellAction[] = [
    ...(link
      ? [
          {
            kind: 'action',
            label: copied === 'link' ? 'Copied' : 'Copy link',
            shortLabel: copied === 'link' ? 'Copied' : 'Link',
            icon: 'link',
            doneIcon: 'check',
            done: copied === 'link',
            onPress: () => copy('link', link),
          } as const,
        ]
      : []),
    {
      kind: 'action',
      label: copied === 'article' ? 'Copied' : 'Copy for agent',
      shortLabel: copied === 'article' ? 'Copied' : 'Agent',
      icon: 'agent',
      doneIcon: 'check',
      done: copied === 'article',
      busy: forAgent === undefined,
      onPress: () => forAgent && copy('article', forAgent),
    },
    ...(link
      ? [
          {
            kind: 'link',
            label: 'Open the Original webpage',
            shortLabel: 'Web',
            icon: 'external',
            href: link,
          } as const,
        ]
      : []),
    ...(discussionUrl
      ? [{ kind: 'link', label: 'Discussion', shortLabel: 'Discuss', icon: 'discussion', href: discussionUrl } as const]
      : []),
  ]
  const textSizeChoice = cellChoice(
    'Text size',
    TEXT_SIZES.map((size) => ({
      value: size,
      label: TEXT_SIZE_LABELS[size],
      icon: TEXT_SIZE_ICONS[size],
      scaleOnly: true,
    })),
    textSize,
    TEXT_SIZE.choose,
  )
  const readingSourceChoice =
    item.link && item.feedContent
      ? cellChoice(
          'Reading Source',
          READING_SOURCE_OPTIONS.map((option) => ({
            ...option,
            shortLabel: READING_SOURCE_SHORT[option.value],
            icon: READING_SOURCE_ICONS[option.value],
          })),
          source,
          setChosen,
        )
      : undefined
  return (
    <article
      className="x-reader x-grid"
      aria-busy={stepping}
      data-entering={entering}
      data-text={textSize}
      data-arrived={arrived ? '' : undefined}
    >
      <ActionCell
        name="Reader View"
        leavesWhileReading
        actions={[
          {
            kind: 'action',
            label: save.shown ? 'Saved' : 'Save',
            icon: 'bookmark',
            activeIcon: 'bookmark-filled',
            pressed: save.shown,
            onPress: save.toggle,
          },
          ...links,
        ]}
        view={readingSourceChoice ? [readingSourceChoice, textSizeChoice] : [textSizeChoice]}
      />
      <span className="visually-hidden" role="status">
        {copied ? COPIED_NOTES[copied] : ''}
      </span>
      <div className="x-reader-label">
        <div className="x-reader-group">
          <BackLink origin={origin} onBack={onBack} />
        </div>
        <ReaderAbout item={item} onOpenFeed={onOpenFeed} failure={phone ? undefined : failure}>
          {shown ? (
            <span className="x-reader-settle">
              {shown.source === source ? '' : `${READING_SOURCE_LABELS[shown.source]} for now, `}
              {shown.content.readingTimeMinutes} min read
              {shown.source === 'feed-content' && shown.content.truncated ? ', shortened' : ''}
            </span>
          ) : sourceState.kind === 'loading' && source === 'original-webpage' ? (
            <span className="x-waiting">{stage ? STAGE_NOTES[stage] : 'Reading the Original webpage'}</span>
          ) : null}
        </ReaderAbout>
      </div>

      <div className="x-reader-main">
        <ReaderHeading item={item} whole={excerptIsAll} />
        {phone ? failure : null}
        <div ref={setArticle}>
          {shown ? (
            <ArticleBody key={shown.source} markdown={shown.content.markdown} />
          ) : sourceState.kind === 'loading' ? (
            <ArticleWaiting />
          ) : null}
        </div>
      </div>

      <Outline article={article} />

      {following ? (
        <RoutedLink
          className="x-grid x-reader-next"
          href={readerPath(following.feedItemId)}
          onNavigate={() => onStep(following.feedItemId)}
        >
          <span className="x-c-label">Next</span>
          <span className="x-c-main">{following.title}</span>
          <span
            className="x-c-side x-tinted"
            data-rhythm={following.feedId === undefined ? 'inactive' : rhythmOf(following.feedId)}
          >
            {following.feedTitle}
          </span>
          <span className="x-c-end">{following.displayTime}</span>
        </RoutedLink>
      ) : null}
    </article>
  )
}

function GlimpsedReader({
  glimpse,
  origin,
  onBack,
  onOpenFeed,
}: Pick<ReaderScreenProps, 'origin' | 'onBack' | 'onOpenFeed'> & { readonly glimpse: ReaderGlimpse }) {
  const textSize = useStoredChoice(TEXT_SIZE)
  return (
    <article className="x-reader x-grid" aria-busy data-entering="whole" data-text={textSize}>
      <div className="x-reader-label">
        <div className="x-reader-group">
          <BackLink origin={origin} onBack={onBack} />
        </div>
        <ReaderAbout item={glimpse} onOpenFeed={onOpenFeed} />
      </div>
      <div className="x-reader-main">
        <ReaderHeading item={glimpse} whole={false} />
        <ArticleWaiting />
      </div>
    </article>
  )
}

function ReaderAbout({
  item,
  onOpenFeed,
  failure,
  children,
}: {
  readonly item: ReaderGlimpse
  onOpenFeed(feedId: number): void
  readonly failure?: ReactNode
  readonly children?: ReactNode
}) {
  const rhythmOf = useRhythmOf()
  return (
    <div className="x-reader-group">
      <div>
        <FeedLink feedId={item.feedId} title={item.feedTitle} rhythm={rhythmOf(item.feedId)} onOpen={onOpenFeed} />
      </div>
      <div className="x-grey">
        {dayTitle(item.date, item.today)}
        {item.displayTime ? `, ${item.displayTime}` : ''}
      </div>
      <div className="x-grey x-reader-held">{children}</div>
      {failure}
    </div>
  )
}

function ReaderFailure({ children }: { readonly children: ReactNode }) {
  return (
    <div className="x-grey x-reader-failed" role="status">
      {children}
    </div>
  )
}

function ReaderHeading({ item, whole }: { readonly item: ReaderGlimpse; readonly whole: boolean }) {
  return (
    <>
      <h1 className="x-reader-title">
        <span>{item.title}</span>
      </h1>
      {item.summary && !item.summaryRepeatsFeedContent ? (
        <p className="x-reader-excerpt" data-whole={whole ? '' : undefined}>
          {item.summary}
        </p>
      ) : null}
    </>
  )
}

const DAY_MS = 86_400_000

function daysAround({ date, today }: Pick<ReaderItem, 'date' | 'today'>): DigestStart {
  const after = utcDayKey(Date.parse(`${date}T12:00:00Z`) + DAY_MS)
  return after > today ? { from: date } : { from: after, through: date }
}

const COPIED_NOTES = { link: 'Link copied.', article: 'Article copied as Markdown.' } as const

function useCopied() {
  const [copied, setCopied] = useState<keyof typeof COPIED_NOTES>()
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = (subject: keyof typeof COPIED_NOTES, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(subject)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(undefined), COPY_RESET_MS)
    })
  }
  return { copied, copy }
}

interface Heading {
  readonly id: string
  readonly text: string
  readonly sub: boolean
}

const OUTLINE_FROM = 3
const OUTLINE_HEADINGS = ':is(h2, h3, h4, h5, h6):not([data-footnotes] *)'

function headingLevel(element: HTMLElement): number {
  return Number(element.tagName.slice(1))
}

function Outline({ article }: { readonly article: HTMLElement | null }) {
  const [headings, setHeadings] = useState<readonly Heading[]>([])
  const [current, setCurrent] = useState<string>()

  useEffect(() => {
    if (!article) return
    const collect = () => {
      const all = [...article.querySelectorAll<HTMLElement>(OUTLINE_HEADINGS)]
      const top = Math.min(...all.map(headingLevel))
      const found = all
        .filter((element) => headingLevel(element) <= top + 1)
        .map((element, index) => {
          element.id = `x-section-${index + 1}`
          return { id: element.id, text: element.textContent ?? '', sub: headingLevel(element) > top }
        })
      setHeadings((shown) =>
        shown.length === found.length && shown.every((heading, index) => heading.text === found[index]?.text)
          ? shown
          : found,
      )
    }
    collect()
    const observer = new MutationObserver(collect)
    observer.observe(article, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [article])

  useEffect(() => {
    if (!article || headings.length < OUTLINE_FROM) return
    const track = () => {
      const line = window.innerHeight * 0.3
      const passed = headings.filter(
        ({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? line) < line,
      )
      setCurrent(passed.at(-1)?.id)
    }
    track()
    window.addEventListener('scroll', track, { passive: true })
    return () => window.removeEventListener('scroll', track)
  }, [article, headings])

  if (headings.length < OUTLINE_FROM) return null
  return (
    <nav className="x-reader-outline" aria-label="Contents">
      <p className="x-grey">Contents</p>
      {headings.map((heading) => (
        <LinkAction
          key={heading.id}
          tone={heading.id === current ? 'ink' : 'grey'}
          data-sub={heading.sub ? '' : undefined}
          aria-current={heading.id === current ? 'location' : undefined}
          onClick={() => document.getElementById(heading.id)?.scrollIntoView({ block: 'start' })}
        >
          {heading.text}
        </LinkAction>
      ))}
    </nav>
  )
}
