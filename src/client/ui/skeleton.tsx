import { SelectField } from './field.js'

type SkeletonProps =
  | {
      readonly shape: 'rows'
      readonly label?: string | undefined
      readonly plain?: boolean
      readonly labelLines?: 1 | 2 | 3
      readonly of?: 'feed-items' | 'feeds'
    }
  | { readonly shape: 'stories'; readonly label: string }
  | { readonly shape: 'text'; readonly lines: number; readonly label?: string | undefined }
  | { readonly shape: 'label'; readonly of: keyof typeof LABEL_WIDTHS; readonly label?: string | undefined }
  | { readonly shape: 'field'; readonly label: string }
  | { readonly shape: 'cadence' }

const LABELS = ['7em', '5em', '8.5em']
const TITLES = ['82%', '56%', '71%', '38%', '90%', '64%', '47%', '76%', '58%', '69%', '42%', '80%']
const FEEDS = ['8em', '6.5em', '9.5em', '7em', '5.5em']
const PROSE = ['97%', '100%', '93%', '99%', '95%', '91%', '98%', '94%']
const PROSE_ENDS = ['58%', '45%', '66%', '52%', '40%']
const LABEL_WIDTHS = {
  feed: '8em',
  site: '8.5em',
  day: '5.5em',
  rhythm: '4em',
  activity: '18em',
  availability: '15.5em',
  subscribed: '11em',
  cadence: '4em',
  weeks: '4.5em',
} as const
const CADENCE_DAYS = Array.from({ length: 26 * 7 }, (_, day) => `day-${day}`)

export function Skeleton(props: SkeletonProps) {
  switch (props.shape) {
    case 'rows':
      return (
        <div className="x-day x-grid x-skeleton" aria-busy="true">
          {props.label ? <span className="visually-hidden">{props.label}</span> : null}
          {(props.labelLines ?? 1) === 1 ? (
            <span className="x-day-label">
              <Bone width="3.5em" />
            </span>
          ) : (
            <span className="x-day-label x-search-feed">
              {LABELS.slice(0, props.labelLines).map((width, index) => (
                <span className={index === 2 ? 'x-skeleton-line x-tonal' : 'x-skeleton-line'} key={width}>
                  <Bone width={width} />
                </span>
              ))}
            </span>
          )}
          <div className={props.plain ? 'x-rows x-plain' : 'x-rows'}>
            {TITLES.map((width, index) => (
              <div className="x-row" key={width}>
                <span className="x-t">
                  <Bone width={props.of === 'feeds' ? (FEEDS[(index + 2) % FEEDS.length] ?? width) : width} />
                </span>
                {props.plain ? null : (
                  <span className="x-f">
                    <Bone width={FEEDS[index % FEEDS.length] ?? width} />
                  </span>
                )}
                <span className="x-d">
                  <Bone width="2.75em" />
                </span>
              </div>
            ))}
          </div>
        </div>
      )
    case 'stories':
      return (
        <div className="x-skeleton" aria-busy="true">
          <span className="visually-hidden">{props.label}</span>
          <div className="x-day x-grid x-overview-band" aria-hidden="true">
            <div className="x-day-label x-topic-head">
              <span>
                <Bone width="5em" />
              </span>
              <span>
                <Bone width="10em" />
              </span>
            </div>
            <div className="x-rows">
              <div className="x-prose">
                {proseWidths(4).map((width) => (
                  <span className="x-skeleton-line" key={width}>
                    <Bone width={width} />
                  </span>
                ))}
              </div>
              <div className="x-overview-colophon">
                <Bone width="14em" />
              </div>
            </div>
          </div>
          <div className="x-grid x-lens-bar" aria-hidden="true">
            <div className="x-lens-tabs">
              <span className="x-lens-tab">
                <Bone width="4.5em" />
              </span>
              <span className="x-lens-tab">
                <Bone width="3em" />
              </span>
            </div>
            <span className="x-lens-meta">
              <Bone width="6em" />
            </span>
          </div>
          <div className="x-day x-grid x-topic" aria-hidden="true">
            <div className="x-day-label x-topic-head">
              <span>
                <Bone width="5.5em" />
              </span>
              <span>
                <Bone width="6em" />
              </span>
            </div>
            <div className="x-rows x-topic-stories">
              {TITLES.map((width, index) => (
                <div className="x-story" key={width}>
                  <div className="x-row">
                    <span className="x-t">
                      <span className="x-title">
                        <Bone width={width} />
                      </span>{' '}
                      <span className="x-attribution">
                        <span className="x-attribution-feeds">
                          <Bone width={FEEDS[index % FEEDS.length] ?? width} />
                        </span>
                      </span>
                    </span>
                    <span className="x-d">
                      <span className="x-time">
                        <Bone width="2.75em" />
                      </span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )
    case 'text': {
      const widths = proseWidths(props.lines)
      return (
        <span className="x-skeleton x-skeleton-text" aria-busy="true">
          {props.label ? <span className="visually-hidden">{props.label}</span> : null}
          {widths.map((width) => (
            <span className="x-skeleton-line" key={width}>
              <Bone width={width} />
            </span>
          ))}
        </span>
      )
    }
    case 'label':
      return (
        <span className="x-skeleton x-skeleton-line" aria-busy="true">
          {props.label ? <span className="visually-hidden">{props.label}</span> : null}
          <Bone width={LABEL_WIDTHS[props.of]} />
        </span>
      )
    case 'field':
      return <SelectField className="x-skeleton" options={[]} disabled aria-busy="true" aria-label={props.label} />
    case 'cadence':
      return (
        <div className="x-cadence x-skeleton" aria-hidden="true">
          {CADENCE_DAYS.map((day) => (
            <i key={day} />
          ))}
        </div>
      )
  }
}

function proseWidths(lines: number): readonly string[] {
  const start = lines % PROSE.length
  const full = [...PROSE.slice(start), ...PROSE.slice(0, start)].slice(0, lines - 1)
  return [...full, PROSE_ENDS[lines % PROSE_ENDS.length] ?? '45%']
}

function Bone({ width }: { readonly width: string }) {
  return <span className="x-bone" style={{ '--x-bone': width }} />
}
