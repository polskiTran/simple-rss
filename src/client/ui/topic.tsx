import type { ReactNode } from 'react'
import { TitleLink } from './links.js'
import { type ListedItem, Row } from './list.js'
import { ModelText } from './model-text.js'
import { SaveButton, useSaveToggle } from './save.js'

export function Topic({
  id,
  name,
  byModel,
  coverage,
  children,
}: {
  readonly id: string
  readonly name: string
  readonly byModel: boolean
  readonly coverage: string
  readonly children: ReactNode
}) {
  const heading = `${id}-name`
  return (
    <section className="x-day x-grid x-topic" id={id} aria-labelledby={heading}>
      <div className="x-day-label x-topic-head">
        <h2 id={heading} className={byModel ? 'x-topic-name' : 'x-grey'}>
          {byModel ? <ModelText>{name}</ModelText> : name}
        </h2>
        <span className="x-grey">{coverage}</span>
      </div>
      <div className="x-rows x-topic-stories">{children}</div>
    </section>
  )
}

type StoryProps =
  | { readonly lead: ReactNode; readonly nested?: ReactNode; readonly coverage?: never; readonly sentence?: never }
  | {
      readonly coverage: string
      readonly sentence: string | null
      readonly nested: ReactNode
      readonly lead?: never
    }

export function Story({ lead, coverage, sentence, nested }: StoryProps) {
  return (
    <div className="x-story">
      {coverage === undefined ? (
        lead
      ) : sentence === null ? (
        <h3 className="x-story-head x-grey">{coverage}</h3>
      ) : (
        <div className="x-story-head">
          <h3 className="x-story-sentence">
            <ModelText>{sentence}</ModelText>
          </h3>{' '}
          <span className="x-story-coverage x-grey">{coverage}</span>
        </div>
      )}
      {nested ? <div className="x-story-nested">{nested}</div> : null}
    </div>
  )
}

export function EntryRow({
  item,
  feed,
  alsoIn,
  time,
  gist,
  onOpen,
}: {
  readonly item: Pick<ListedItem, 'feedItemId' | 'title' | 'saved'>
  readonly feed: ReactNode
  readonly alsoIn: readonly string[]
  readonly time: string | null
  readonly gist: string | null
  onOpen(feedItemId: number): void
}) {
  const { shown, toggle } = useSaveToggle(item)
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
            {time === null ? null : (
              <>
                <span className="x-attribution-comma x-grey">, </span>
                <span className="x-time x-grey x-num">{time}</span>
              </>
            )}
          </span>
          {gist ? (
            <span className="x-gist">
              <span className="visually-hidden">Gist: </span>
              <ModelText>{gist}</ModelText>
            </span>
          ) : null}
        </>
      }
      end={<SaveButton title={item.title} shown={shown} onToggle={toggle} />}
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
