import { type ReactNode, useEffect, useRef } from 'react'
import { Action, ActionRow } from './action.js'
import { LedgerRow } from './ledger.js'

export function Confirmation({
  consequence,
  busy,
  onConfirm,
  onCancel,
  children,
}: {
  readonly consequence: string
  readonly busy: boolean
  onConfirm(): void
  onCancel(): void
  readonly children: ReactNode
}) {
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => confirm.current?.focus(), [])

  return (
    <LedgerRow label="">
      <div className="x-confirm">
        <p className="x-grey">{consequence}</p>
        <ActionRow>
          <Action ref={confirm} busy={busy} onClick={onConfirm}>
            {children}
          </Action>
          <Action tone="grey" disabled={busy} onClick={onCancel}>
            Cancel
          </Action>
        </ActionRow>
      </div>
    </LedgerRow>
  )
}
