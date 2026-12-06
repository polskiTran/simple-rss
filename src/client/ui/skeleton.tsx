import { SelectField } from './field.js'

type SkeletonProps =
  | {
      readonly shape: 'rows'
      readonly label?: string | undefined
      readonly plain?: boolean
      readonly labelLines?: 1 | 2 | 3
    }
  | { readonly shape: 'text'; readonly lines: number; readonly label?: string | undefined }
  | { readonly shape: 'field'; readonly label: string }
  | { readonly shape: 'cadence' }

const LABELS = ['7em', '5em', '8.5em']
const TITLES = ['82%', '56%', '71%', '38%', '90%', '64%', '47%', '76%', '58%', '69%', '42%', '80%']
const FEEDS = ['8em', '6.5em', '9.5em', '7em', '5.5em']
const PROSE = ['97%', '100%', '93%', '99%', '95%', '91%', '98%', '94%']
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
              {LABELS.slice(0, props.labelLines).map((width) => (
                <span className="x-skeleton-line" key={width}>
                  <Bone width={width} />
                </span>
              ))}
            </span>
          )}
          <div className={props.plain ? 'x-rows x-plain' : 'x-rows'}>
            {TITLES.map((width, index) => (
              <div className="x-row" key={width}>
                <span className="x-t">
                  <Bone width={width} />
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
    case 'text': {
      const widths = props.lines === 1 ? ['45%'] : [...PROSE.slice(0, props.lines - 1), '62%']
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

function Bone({ width }: { readonly width: string }) {
  return <span className="x-bone" style={{ '--x-bone': width }} />
}
