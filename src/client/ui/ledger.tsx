import type { ReactNode } from 'react'
import type { Rhythm } from '../../shared/rhythm.js'

export function Ledger({ children }: { readonly children: ReactNode }) {
  return <header className="x-ledger">{children}</header>
}

export function LedgerRow({
  label,
  side,
  end,
  actions,
  mobile = 'stack',
  children,
}: {
  readonly label: ReactNode
  readonly side?: ReactNode
  readonly end?: ReactNode
  readonly actions?: ReactNode
  readonly mobile?: 'side' | 'stack'
  readonly children?: ReactNode
}) {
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
}: {
  readonly id: string
  readonly label: ReactNode
  readonly labelExtra?: ReactNode
  readonly rhythm?: Rhythm
  readonly lane?: boolean
  readonly plain?: boolean
  readonly aside?: ReactNode
  readonly customBody?: ReactNode
  readonly children?: ReactNode
}) {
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
