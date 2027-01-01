import { type ReactNode, useEffect, useRef } from 'react'
import { Action, ActionRow } from './action.js'
import { LedgerRow } from './ledger.js'

type ConfirmationLayout = 'ledger' | 'form'

export function Confirmation({
  consequence,
  busy,
  busyLabel,
  layout = 'ledger',
  onConfirm,
  onCancel,
  children,
}: {
  readonly consequence: string
  readonly busy: boolean
  readonly busyLabel?: string
  readonly layout?: ConfirmationLayout
  onConfirm(): void
  onCancel(): void
  readonly children: ReactNode
}) {
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => confirm.current?.focus(), [])

  const question = (
    <div className="x-confirm">
      <p className="x-grey">{consequence}</p>
      <ActionRow>
        <Action
          ref={confirm}
          look="filled"
          tone="danger"
          busy={busy}
          {...(busyLabel === undefined ? {} : { busyLabel })}
          onClick={onConfirm}
        >
          {children}
        </Action>
        <Action look="tonal" disabled={busy} onClick={onCancel}>
          Cancel
        </Action>
      </ActionRow>
    </div>
  )
  return layout === 'form' ? question : <LedgerRow label="">{question}</LedgerRow>
}
