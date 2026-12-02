import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  type Digest,
  type DigestStart,
  type FeedContent,
  type ReaderArticle,
  type ReaderDeadlineStage,
  type ReaderItem,
  type ReadingSource,
  utcDayKey,
} from '../../shared/api.js'
import { fetchDigest, fetchReaderItem } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import { dayTitle } from '../day-names.js'
import { editable } from '../editable.js'
import { articleFailure, fetchArticleThroughDeadlines, STAGE_NOTES } from '../reader-article.js'
import { READING_SOURCE_LABELS, READING_SOURCE_OPTIONS, resolvedReadingSource } from '../reading-source.js'
import { type Origin, readerPath } from '../routing.js'
import { storedChoice, useStoredChoice } from '../stored-choice.js'
import {
  Action,
  ActionRow,
  BackLink,
  ExternalLink,
  FeedLink,
  LinkAction,
  LoadFailure,
  Options,
  RoutedLink,
  SaveAction,
  useRhythmOf,
} from '../ui/index.js'
import { useResource, valueInView } from '../use-resource.js'
import { queueAround } from './firehose.js'

const loadArticleMarkdown = () => import('../components/article-markdown.js')
const ArticleMarkdown = lazy(async () => ({
  default: (await loadArticleMarkdown()).ArticleMarkdown,
}))

const TEXT_SIZE = storedChoice('text-size', ['medium', 'small', 'large'])
const TEXT_SIZE_LABELS = { small: 'Small', medium: 'Medium', large: 'Large' } as const satisfies Record<
  (typeof TEXT_SIZE.options)[number],
  string
>

const TEXT_SIZES = ['small', 'medium', 'large'] as const satisfies readonly (typeof TEXT_SIZE.options)[number][]

const QUEUE_LENGTH = 8
const COPY_RESET_MS = 2_000

interface ReaderScreenProps {
  readonly feedItemId: number
  readonly origin: Origin
  onBack(origin: Origin): void
  onStep(feedItemId: number): void
  onOpenFeed(feedId: number): void
}

export function ReaderScreen({ feedItemId, origin, onBack, onStep, onOpenFeed }: ReaderScreenProps) {
  useEffect(() => {
    void loadArticleMarkdown()
  }, [])
  const [state, { retry, set }] = useResource(String(feedItemId), (signal) => fetchReaderItem(feedItemId, signal))
  const item = valueInView(state)
  useScreenTitle(state.kind === 'loaded' ? state.value.title : undefined)

  if (!item) {
    const failed = state.kind === 'unavailable' || state.kind === 'unreachable'
    return (
      <div className="x-reader x-grid" aria-busy={!failed}>
        <div className="x-reader-label">
          <div className="x-reader-group">
            <BackLink origin={origin} onBack={onBack} />
          </div>
        </div>
        <div className="x-reader-main">
          {failed ? (
            <p>
              <LoadFailure subject="The Feed Item" kind={state.kind} onRetry={retry} />
            </p>
          ) : (
            <p className="x-grey x-reader-waiting x-waiting">Opening the Feed Item</p>
          )}
        </div>
      </div>
    )
  }

  return (
    <ReaderInDigest
      item={item}
      stepping={state.kind === 'loading' || item.feedItemId !== feedItemId}
      origin={origin}
      onBack={onBack}
      onStep={onStep}
      onOpenFeed={onOpenFeed}
      onSaved={(saved) => set((current) => ({ ...current, saved }))}
    />
  )
}

interface ReaderInDigestProps extends Omit<ReaderScreenProps, 'feedItemId'> {
  readonly item: ReaderItem
  readonly stepping: boolean
  onSaved(saved: boolean): void
}

function ReaderInDigest({ item, ...reader }: ReaderInDigestProps) {
  const [digestState] = useResource(`around ${item.date}`, (signal) => fetchDigest(daysAround(item), signal))
  const [entry, setEntry] = useState<number | undefined>(item.feedItemId)
  if (entry !== undefined && entry !== item.feedItemId) setEntry(undefined)
  return (
    <OpenReader
      key={item.feedItemId}
      item={item}
      around={valueInView(digestState)}
      entering={entry === item.feedItemId}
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
  around,
  entering,
  stepping,
  origin,
  onBack,
  onStep,
  onOpenFeed,
  onSaved,
}: ReaderInDigestProps & { readonly around: Digest | undefined; readonly entering: boolean }) {
  const rhythmOf = useRhythmOf()
  const textSize = useStoredChoice(TEXT_SIZE)
  const [chosen, setChosen] = useState<ReadingSource>(item.readingSource)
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
  const queue = around
    ? queueAround(around.groups, item.feedItemId, (feedId) => rhythmOf(feedId) === 'firehose', QUEUE_LENGTH)
    : undefined
  const nextFromServer: readonly NextItem[] = item.nextInDigest ? [{ ...item.nextInDigest, feedId: undefined }] : []
  const next = queue && queue.next.length > 0 ? queue.next : nextFromServer
  const [following] = next
  const previous = queue?.previous

  const failed = sourceState.kind === 'unavailable' || sourceState.kind === 'unreachable'
  const loaded = sourceState.kind === 'loaded' && sourceState.value.source === source ? sourceState.value : undefined
  const fallback = (source === 'feed-content' || failed) && item.feedContent ? item.feedContent : undefined
  const shown: Shown | undefined = loaded ?? (fallback ? { source: 'feed-content', content: fallback } : undefined)
  const stage = sourceState.kind === 'loading' ? sourceState.progress : undefined
  const [article, setArticle] = useState<HTMLElement | null>(null)
  const [contentAtOpen] = useState(shown?.content)
  const arrived = shown !== undefined && shown.content !== contentAtOpen
  const excerptIsAll = failed && !shown

  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || editable(event.target)) return
    if (event.key === 'j' && following) onStep(following.feedItemId)
    else if (event.key === 'k' && previous) onStep(previous.feedItemId)
    else if (event.key === 'Escape') onBack(origin)
  })
  useEffect(() => {
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])

  const time = queue?.reading.displayTime
  return (
    <article
      className="x-reader x-grid"
      aria-busy={stepping}
      data-entering={entering ? '' : undefined}
      data-text={textSize}
      data-arrived={arrived ? '' : undefined}
    >
      <div className="x-reader-label">
        <div className="x-reader-group">
          <BackLink origin={origin} onBack={onBack} />
        </div>
        <div className="x-reader-group">
          <div>
            <FeedLink feedId={item.feedId} title={item.feedTitle} rhythm={rhythmOf(item.feedId)} onOpen={onOpenFeed} />
          </div>
          <div className="x-grey">
            {dayTitle(item.date, item.today)}
            {time ? `, ${time}` : ''}
          </div>
          <div className="x-grey x-reader-held">
            {shown ? (
              <span className="x-reader-settle">
                {shown.content.readingTimeMinutes} min read
                {shown.source === 'feed-content' && shown.content.truncated ? ', shortened' : ''}
              </span>
            ) : null}
          </div>
        </div>
        <div className="x-reader-group">
          <div>
            <SaveAction
              alwaysShown
              feedItemId={item.feedItemId}
              title={item.title}
              saved={item.saved}
              onSaved={onSaved}
            />
          </div>
          {item.discussionUrl ? (
            <div>
              <ExternalLink tone="grey" href={item.discussionUrl}>
                Discussion
              </ExternalLink>
            </div>
          ) : null}
          {item.link ? (
            <div>
              <ExternalLink tone="grey" href={item.link}>
                Open the Original webpage
              </ExternalLink>
            </div>
          ) : null}
          {item.link ? <CopyLink link={item.link} /> : null}
        </div>
        <div className="x-reader-group x-reader-choices">
          <Options
            label="Reading Source"
            options={READING_SOURCE_OPTIONS.map((option) => ({
              ...option,
              disabled: option.value === 'feed-content' ? !item.feedContent : !item.link,
            }))}
            value={source}
            onChange={setChosen}
          />
          {shown && shown.source !== source ? (
            <div className="x-grey x-reader-settle">{READING_SOURCE_LABELS[shown.source]} for now</div>
          ) : null}
          <Options
            label="Text size"
            options={TEXT_SIZES.map((size) => ({ value: size, label: TEXT_SIZE_LABELS[size] }))}
            value={textSize}
            onChange={TEXT_SIZE.choose}
          />
        </div>
        <div className="x-reader-group x-reader-progress">
          <ReadProgress />
        </div>
      </div>

      <div className="x-reader-main">
        <h1 className="x-reader-title">{item.title}</h1>
        {item.summary ? (
          <p className="x-reader-excerpt" data-whole={excerptIsAll ? '' : undefined}>
            {item.summary}
          </p>
        ) : null}
        <div ref={setArticle}>
          {shown ? (
            <Suspense fallback={null}>
              <div key={shown.source} className="x-reader-body">
                <ArticleMarkdown markdown={shown.content.markdown} />
              </div>
            </Suspense>
          ) : null}
        </div>
        {sourceState.kind === 'loading' && source === 'original-webpage' ? (
          <p className="x-grey x-reader-waiting x-waiting">
            {stage ? STAGE_NOTES[stage] : 'Reading the Original webpage'}
          </p>
        ) : null}
        <div role="status">
          {(sourceState.kind === 'unavailable' || sourceState.kind === 'unreachable') && item.link ? (
            <div className="x-reader-failed">
              <p>{articleFailure(sourceState.error)}</p>
              <ActionRow>
                <Action onClick={retrySource}>Retry</Action>
                <ExternalLink href={item.link}>Open the Original webpage</ExternalLink>
              </ActionRow>
            </div>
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

const DAY_MS = 86_400_000

function daysAround({ date, today }: Pick<ReaderItem, 'date' | 'today'>): DigestStart {
  const after = utcDayKey(Date.parse(`${date}T12:00:00Z`) + DAY_MS)
  return after > today ? { from: date } : { from: after, through: date }
}

function CopyLink({ link }: { readonly link: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <div>
      <LinkAction
        onClick={() => {
          void navigator.clipboard?.writeText(link).then(() => {
            setCopied(true)
            window.clearTimeout(timer.current)
            timer.current = window.setTimeout(() => setCopied(false), COPY_RESET_MS)
          })
        }}
      >
        {copied ? 'Copied' : 'Copy link'}
      </LinkAction>
      <span className="visually-hidden" role="status">
        {copied ? 'Link copied.' : ''}
      </span>
    </div>
  )
}

function ReadProgress() {
  const [percent, setPercent] = useState<number>()
  useEffect(() => {
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const room = document.documentElement.scrollHeight - window.innerHeight
        setPercent(room > 0 ? Math.min(100, Math.round((100 * window.scrollY) / room)) : undefined)
      })
    }
    measure()
    const grown = new ResizeObserver(measure)
    grown.observe(document.body)
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      grown.disconnect()
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [])
  return <div className="x-grey x-num">{percent === undefined ? null : `${percent}% read`}</div>
}

interface Heading {
  readonly id: string
  readonly text: string
  readonly sub: boolean
}

const OUTLINE_FROM = 3

function Outline({ article }: { readonly article: HTMLElement | null }) {
  const [headings, setHeadings] = useState<readonly Heading[]>([])
  const [current, setCurrent] = useState<string>()

  useEffect(() => {
    if (!article) return
    const collect = () => {
      const found = [...article.querySelectorAll<HTMLElement>('h2, h3')].map((element, index) => {
        element.id = `x-section-${index + 1}`
        return { id: element.id, text: element.textContent ?? '', sub: element.tagName === 'H3' }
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
