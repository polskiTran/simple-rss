import type { ReactNode } from 'react'
import { ModelText } from './model-text.js'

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
        <h3 className="x-story-sentence x-grey">{coverage}</h3>
      ) : (
        <>
          <h3 className="x-story-sentence">
            <ModelText>{sentence}</ModelText>
          </h3>
          <span className="x-story-coverage x-grey">{coverage}</span>
        </>
      )}
      {nested ? <div className="x-story-nested">{nested}</div> : null}
    </div>
  )
}
