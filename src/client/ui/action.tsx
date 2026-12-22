import { Button } from '@base-ui/react/button'
import type { ComponentProps, ReactNode } from 'react'
import { RoutedLink } from './links.js'

type ActionLook = 'word' | 'underlined' | 'filled'

const LOOK_CLASS = {
  word: 'x-action',
  underlined: 'x-action x-underlined',
  filled: 'x-action x-filled',
} as const satisfies Record<ActionLook, string>

type ActionProps = Omit<ComponentProps<typeof Button>, 'className' | 'focusableWhenDisabled'> & {
  readonly busy?: boolean
  readonly busyLabel?: string
  readonly look?: ActionLook
  readonly tone?: 'ink' | 'grey'
  readonly className?: string
  readonly focusableWhenDisabled?: boolean
}

export function Action({
  busy = false,
  busyLabel,
  disabled,
  look = 'word',
  tone = 'ink',
  className,
  focusableWhenDisabled = true,
  children,
  ...props
}: ActionProps) {
  const base = tone === 'grey' ? `${LOOK_CLASS[look]} x-grey` : LOOK_CLASS[look]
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
      readonly download?: never
      onNavigate(): void
      readonly children: ReactNode
    }
  | {
      readonly href: string
      readonly download: string
      readonly onNavigate?: never
      readonly children: ReactNode
    }
)

export function ActionLink({ href, download, onNavigate, look = 'word', children }: ActionLinkProps) {
  if (onNavigate) {
    return (
      <RoutedLink className={LOOK_CLASS[look]} href={href} onNavigate={onNavigate}>
        {children}
      </RoutedLink>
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

export function FileAction({
  label,
  busy = false,
  accept,
  onFile,
}: {
  readonly label: string
  readonly busy?: boolean
  readonly accept: string
  onFile(file: File): void
}) {
  return (
    <label className="x-action x-file" aria-busy={busy}>
      {label}
      <input
        className="visually-hidden"
        type="file"
        accept={accept}
        disabled={busy}
        onChange={(event) => {
          const [file] = event.target.files ?? []
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
    </label>
  )
}
