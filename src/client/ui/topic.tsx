import { Button } from '@base-ui/react/button'
import { Fragment, type KeyboardEvent, type ReactNode, useRef } from 'react'
import { flushSync } from 'react-dom'
import type { BriefingPart } from '../../shared/api.js'
import type { Rhythm } from '../../shared/rhythm.js'
import { playFold, playUnfold } from '../motion.js'
import { readerPath } from '../routing.js'
import { Action } from './action.js'
import { RoutedLink, TitleLink } from './links.js'
import { type ListedItem, Row } from './list.js'
import { ModelText } from './model-text.js'
import { SaveButton, useSaveToggle } from './save.js'

export function OverviewBand({
  coverage,
  status,
  children,
}: {
  readonly coverage: string
  readonly status: ReactNode
  readonly children: string
}) {
  return (
    <section className="x-day x-grid x-overview-band" id="overview" aria-labelledby="overview-name">
      <div className="x-day-label x-topic-head">
        <h2 id="overview-name" className="x-topic-name">
          Overview
        </h2>
        <span className="x-grey x-num">{coverage}</span>
        <p className="x-topic-status">{status}</p>
      </div>
      <div className="x-rows">
        <p className="x-prose">{children}</p>
      </div>
    </section>
  )
}

export interface LensOption<Value extends string> {
  readonly value: Value
  readonly label: string
}

export function StoriesLensBar<Value extends string>({
  options,
  value,
  meta,
  onChange,
}: {
  readonly options: readonly LensOption<Value>[]
  readonly value: Value
  readonly meta: string
  onChange(value: Value): void
}) {
  const refs = useRef<(HTMLElement | null)[]>([])
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (delta === 0) return
    event.preventDefault()
    const next = (index + delta + options.length) % options.length
    const chosen = options[next]
    if (!chosen) return
    onChange(chosen.value)
    refs.current[next]?.focus()
  }
  return (
    <div className="x-grid x-lens-bar">
      <div className="x-lens-tabs" role="tablist" aria-label="Stories view">
        {options.map((option, index) => (
          <Button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element
            }}
            role="tab"
            className="x-lens-tab"
            aria-selected={option.value === value}
            tabIndex={option.value === value ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <span className="x-lens-meta">{meta}</span>
    </div>
  )
}

export function Topic({
  id,
  name,
  byModel,
  coverage,
  sublabel,
  status,
  prominent = byModel,
  briefing,
  children,
}: {
  readonly id: string
  readonly name: string
  readonly byModel: boolean
  readonly coverage: string
  readonly sublabel?: string | undefined
  readonly status?: ReactNode
  readonly prominent?: boolean
  readonly briefing?: ReactNode
  readonly children: ReactNode
}) {
  const heading = `${id}-name`
  return (
    <section className="x-day x-grid x-topic" id={id} aria-labelledby={heading}>
      <div className="x-day-label x-topic-head">
        <h2 id={heading} className={prominent ? 'x-topic-name' : 'x-grey'}>
          {byModel ? <ModelText>{name}</ModelText> : name}
        </h2>
        <span className="x-grey x-num">{coverage}</span>
        {sublabel ? <span className="x-grey x-num">{sublabel}</span> : null}
        {status ? <p className="x-topic-status">{status}</p> : null}
      </div>
      {briefing ? <div className="x-topic-briefing">{briefing}</div> : null}
      <div className="x-rows x-topic-stories">{children}</div>
    </section>
  )
}

export interface CitationTarget {
  readonly rhythm: Rhythm
  readonly title: string
}

type BriefingRun =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'group'; readonly citations: readonly Extract<BriefingPart, { kind: 'citation' }>[] }

function groupedParts(parts: readonly BriefingPart[]): readonly BriefingRun[] {
  const runs: BriefingRun[] = []
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]
    if (!part) continue
    if (part.kind === 'text') {
      runs.push({ kind: 'text', text: part.text })
      continue
    }
    const citations: Extract<BriefingPart, { kind: 'citation' }>[] = [part]
    while (index + 2 < parts.length) {
      const gap = parts[index + 1]
      const next = parts[index + 2]
      if (gap?.kind === 'text' && /^[\s,]*$/.test(gap.text) && next?.kind === 'citation') {
        citations.push(next)
        index += 2
      } else {
        break
      }
    }
    runs.push({ kind: 'group', citations })
  }
  return runs
}

const WORD_JOINER = '\u2060'

export function Briefing({
  parts,
  targetOf,
  onOpenItem,
}: {
  readonly parts: readonly BriefingPart[]
  targetOf(feedItemId: number): CitationTarget | undefined
  onOpenItem(feedItemId: number): void
}) {
  return (
    <p className="x-prose x-briefing">
      {groupedParts(parts).map((run, index) =>
        run.kind === 'text' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one immutable briefing paragraph
          <Fragment key={index}>{run.text}</Fragment>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static citation groups of one immutable briefing paragraph
          <Fragment key={index}>
            <span className="x-cite-paren">(</span>
            {WORD_JOINER}
            {run.citations.map((citation, citeIndex) => {
              const target = targetOf(citation.feedItemId)
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: static citations within one immutable briefing group
                <Fragment key={`${citation.feedItemId}-${citeIndex}`}>
                  {citeIndex > 0 ? (
                    <>
                      {WORD_JOINER}
                      <span className="x-cite-paren">, </span>
                    </>
                  ) : null}
                  <RoutedLink
                    className="x-cite"
                    data-rhythm={target?.rhythm ?? 'inactive'}
                    dir="auto"
                    href={readerPath(citation.feedItemId)}
                    title={target?.title}
                    onNavigate={() => onOpenItem(citation.feedItemId)}
                  >
                    {citation.feedTitle}
                  </RoutedLink>
                </Fragment>
              )
            })}
            {WORD_JOINER}
            <span className="x-cite-paren">)</span>
          </Fragment>
        ),
      )}
    </p>
  )
}

export function TopicDisclosure({
  open,
  label,
  openLabel,
  onToggle,
  children,
}: {
  readonly open: boolean
  readonly label: string
  readonly openLabel: string
  onToggle(): void
  readonly children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const press = async () => {
    const element = box.current
    if (!element) {
      onToggle()
      return
    }
    if (!open || closing.current) {
      closing.current = false
      const before = element.getBoundingClientRect().height || element.offsetHeight
      flushSync(onToggle)
      playUnfold(element, head.current, before)
      return
    }
    closing.current = true
    await playFold(element, head.current, () => {
      if (closing.current) flushSync(onToggle)
    })
    closing.current = false
  }
  return (
    <div ref={box} className="x-topic-disclosure-box">
      <Action ref={head} tone="grey" aria-expanded={open} onClick={() => void press()}>
        {open ? openLabel : label}
      </Action>
      {open ? <div className="x-topic-items">{children}</div> : null}
    </div>
  )
}

export function StoriesFold({
  open,
  feedTitle,
  rhythm,
  count,
  latest,
  onToggle,
  children,
}: {
  readonly open: boolean
  readonly feedTitle: string
  readonly rhythm: Rhythm
  readonly count: string
  readonly latest: string
  onToggle(): void
  readonly children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const closing = useRef(false)
  const press = async () => {
    const element = box.current
    if (!element) {
      onToggle()
      return
    }
    if (!open || closing.current) {
      closing.current = false
      const before = element.getBoundingClientRect().height || element.offsetHeight
      flushSync(onToggle)
      playUnfold(element, head.current, before)
      return
    }
    closing.current = true
    await playFold(element, head.current, () => {
      if (closing.current) flushSync(onToggle)
    })
    closing.current = false
  }
  return (
    <div ref={box} className="x-fold x-stories-fold" data-open={open ? '' : undefined}>
      <Row
        ref={head}
        className="x-fold-head"
        main={
          <Button
            className="x-fold-toggle"
            aria-expanded={open}
            aria-label={`${open ? `Hide ${count}` : `Show ${count}`} from ${feedTitle}`}
            onClick={() => void press()}
          >
            <span className="x-fold-word">
              <span className="x-feed" data-rhythm={rhythm}>
                {feedTitle}
              </span>
              <span className="x-grey"> · </span>
              <span className="x-num">{count}</span>
            </span>
            {open ? null : <span className="x-fold-hint">{latest}</span>}
          </Button>
        }
        end={<span className="x-grey">{open ? 'Hide' : 'Show'}</span>}
      />
      {open ? <div className="x-fold-body">{children}</div> : null}
    </div>
  )
}

export function AlsoSplit() {
  return <div className="x-also-split" aria-hidden="true" />
}

type StoryProps =
  | { readonly lead: ReactNode; readonly nested?: ReactNode; readonly coverage?: never; readonly sentence?: never }
  | {
      readonly coverage: string
      readonly sentence: string | null
      readonly nested: ReactNode
      readonly overflow?: { readonly label: string; onExpand(): void } | undefined
      readonly lead?: never
    }

export function Story(props: StoryProps) {
  const { nested } = props
  return (
    <div className="x-story">
      {props.coverage === undefined ? (
        props.lead
      ) : props.sentence === null ? (
        <h3 className="x-story-head x-grey">{props.coverage}</h3>
      ) : (
        <div className="x-story-head">
          <h3 className="x-story-sentence">
            <ModelText>{props.sentence}</ModelText>
          </h3>{' '}
          <span className="x-story-coverage x-grey x-num">{props.coverage}</span>
        </div>
      )}
      {nested ? (
        <div className="x-story-nested">
          {nested}
          {props.coverage !== undefined && props.overflow ? (
            <Row
              main={
                <Action tone="grey" onClick={props.overflow.onExpand}>
                  {props.overflow.label}
                </Action>
              }
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function EntryRow({
  item,
  feed,
  alsoIn,
  time,
  gist,
  note,
  onOpen,
}: {
  readonly item: Pick<ListedItem, 'feedItemId' | 'title' | 'saved'>
  readonly feed: ReactNode
  readonly alsoIn: readonly string[]
  readonly time: string | null
  readonly gist?: string | null
  readonly note?: string | null
  onOpen(feedItemId: number): void
}) {
  const { shown, toggle } = useSaveToggle(item)
  const line = note ?? gist ?? null
  const prefix = note ? 'Note: ' : 'Gist: '
  return (
    <Row
      saved={shown}
      main={
        <>
          <TitleLink item={item} onOpen={onOpen} />{' '}
          <span className="x-attribution">
            <span className="x-attribution-feeds">
              {feed}
              {alsoIn.length === 0 ? null : <span className="x-also-in x-grey">, also in {listed(alsoIn)}</span>}
            </span>
          </span>
          {line ? (
            <span className="x-gist">
              <span className="visually-hidden">{prefix}</span>
              <ModelText>{line}</ModelText>
            </span>
          ) : null}
        </>
      }
      end={
        <>
          <SaveButton title={item.title} shown={shown} onToggle={toggle} />
          {time === null ? null : <span className="x-time x-grey x-num">{time}</span>}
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
