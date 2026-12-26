import type { ComponentProps } from 'react'
import type { FailureKind } from '../api.js'
import { Action } from './action.js'

export function Notice({
  grey = false,
  sticky = false,
  className,
  children,
  ...line
}: ComponentProps<'p'> & { readonly grey?: boolean; readonly sticky?: boolean }) {
  const classes = ['x-grid', 'x-notice', sticky ? 'x-save-failure' : undefined, className].filter(Boolean).join(' ')
  return (
    <p {...line} className={classes}>
      <span className={grey ? 'x-c-main x-grey' : 'x-c-main'}>{children}</span>
    </p>
  )
}

export function InlineStatus({ grey = false, message }: { readonly grey?: boolean; readonly message: string }) {
  return (
    <p className={grey ? 'x-grey' : undefined} role="status">
      {message}
    </p>
  )
}

export function LoadFailure({
  subject,
  kind,
  onRetry,
}: {
  readonly subject: string
  readonly kind: FailureKind
  onRetry(): void
}) {
  return (
    <>
      {subject} {kind === 'unreachable' ? 'can’t be reached.' : 'didn’t load.'} <Action onClick={onRetry}>Retry</Action>
    </>
  )
}
