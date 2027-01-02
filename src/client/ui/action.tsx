import { Button } from '@base-ui/react/button'
import type { ComponentProps, ReactNode } from 'react'
import { RoutedLink } from './links.js'

type ActionLook = 'underlined' | 'tonal' | 'filled'

const LOOK_CLASS = {
  underlined: 'x-action x-underlined',
  tonal: 'x-action x-tonal',
  filled: 'x-action x-filled',
} as const satisfies Record<ActionLook, string>

type LookAndTone =
  | { readonly look?: 'underlined'; readonly tone?: 'ink' | 'grey' }
  | { readonly look: 'tonal'; readonly tone?: 'ink' }
  | { readonly look: 'filled'; readonly tone?: 'ink' | 'danger' }

const TONE_CLASS = { ink: '', grey: ' x-grey', danger: ' x-danger' } as const

type ActionProps = Omit<ComponentProps<typeof Button>, 'className' | 'focusableWhenDisabled'> &
  LookAndTone & {
    readonly busy?: boolean
    readonly busyLabel?: string
    readonly className?: string
    readonly focusableWhenDisabled?: boolean
  }

export function Action({
  busy = false,
  busyLabel,
  disabled,
  look = 'underlined',
  tone = 'ink',
  className,
  focusableWhenDisabled = true,
  children,
  ...props
}: ActionProps) {
  const base = `${LOOK_CLASS[look]}${TONE_CLASS[tone]}`
  return (
    <Button
      {...props}
      className={className ? `${base} ${className}` : base}
      focusableWhenDisabled={focusableWhenDisabled}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busyLabel === undefined ? children : <EitherLabel first={children} second={busyLabel} showSecond={busy} />}
    </Button>
  )
}

export function EitherLabel({
  first,
  second,
  showSecond,
}: {
  readonly first: ReactNode
  readonly second: ReactNode
  readonly showSecond: boolean
}) {
  return (
    <span className="x-either">
      <span aria-hidden={showSecond || undefined}>{first}</span>
      <span aria-hidden={!showSecond || undefined}>{second}</span>
    </span>
  )
}

type ActionLinkProps = { readonly look?: ActionLook } & (
  | {
      readonly href: string
      readonly external: true
      readonly download?: never
      readonly onNavigate?: never
      readonly children: ReactNode
    }
  | {
      readonly href: string
      readonly external?: never
      readonly download?: never
      onNavigate(): void
      readonly children: ReactNode
    }
  | {
      readonly href: string
      readonly external?: never
      readonly download: string
      readonly onNavigate?: never
      readonly children: ReactNode
    }
)

export function ActionLink({ href, external, download, onNavigate, look = 'underlined', children }: ActionLinkProps) {
  if (onNavigate) {
    return (
      <RoutedLink className={LOOK_CLASS[look]} href={href} onNavigate={onNavigate}>
        {children}
      </RoutedLink>
    )
  }
  if (external) {
    return (
      <a className={LOOK_CLASS[look]} href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }
  return (
    <a className={LOOK_CLASS[look]} href={href} download={download}>
      {children}
    </a>
  )
}

export function ActionRow({ children }: { readonly children: ReactNode }) {
  return <span className="x-actions">{children}</span>
}

export function LinkAction({
  tone = 'grey',
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'className'> & {
  readonly tone?: 'ink' | 'grey'
  readonly className?: string
}) {
  const base = tone === 'grey' ? 'x-grey x-link' : 'x-link'
  return <Button {...props} className={className ? `${base} ${className}` : base} />
}
