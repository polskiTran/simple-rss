import type { ReactNode } from 'react'
import type { Rhythm } from '../../shared/rhythm.js'

export function Ledger({ children }: { readonly children: ReactNode }) {
  return <header className="x-ledger">{children}</header>
}

type LedgerRowEnd =
  | { readonly end?: ReactNode; readonly actions?: never }
  | { readonly end?: never; readonly actions?: ReactNode }

type LedgerRowProps = {
  readonly label: ReactNode
  readonly side?: ReactNode
  readonly mobile?: 'side' | 'stack'
  readonly children?: ReactNode
} & LedgerRowEnd

export function LedgerRow({ label, side, end, actions, mobile = 'stack', children }: LedgerRowProps) {
  return (
    <div className="x-grid x-ledger-row" data-mobile={mobile === 'side' ? 'side' : undefined}>
      <div className="x-c-label">{label}</div>
      <div className="x-c-main">{children}</div>
      {side === undefined ? null : <div className="x-c-side">{side}</div>}
      {end === undefined ? null : <div className="x-c-end">{end}</div>}
      {actions === undefined ? null : <div className="x-c-end x-ledger-actions">{actions}</div>}
    </div>
  )
}

type SectionLabelStyle =
  | { readonly rhythm?: Rhythm; readonly labelExtra?: never }
  | { readonly rhythm?: never; readonly labelExtra?: ReactNode }

type SectionProps = {
  readonly id: string
  readonly label: ReactNode
  readonly lane?: boolean
  readonly plain?: boolean
  readonly aside?: ReactNode
  readonly customBody?: ReactNode
  readonly children?: ReactNode
} & SectionLabelStyle

export function Section({
  id,
  label,
  labelExtra,
  rhythm,
  lane = false,
  plain = false,
  aside,
  customBody,
  children,
}: SectionProps) {
  const heading = (
    <h2
      className={labelExtra ? undefined : rhythm ? 'x-day-label x-tinted' : 'x-day-label'}
      id={id}
      data-rhythm={labelExtra ? undefined : rhythm}
    >
      {label}
    </h2>
  )
  return (
    <section className="x-day x-grid" data-lane={lane ? '' : undefined} aria-labelledby={id}>
      {labelExtra ? (
        <div className="x-day-label x-search-feed">
          {heading}
          {labelExtra}
        </div>
      ) : (
        heading
      )}
      {customBody ?? <div className={plain ? 'x-rows x-plain' : 'x-rows'}>{children}</div>}
      {aside}
    </section>
  )
}
