import { Button } from '@base-ui/react/button'
import type { ComponentProps, ReactNode } from 'react'
import { RoutedLink } from './links.js'

type ActionProps = Omit<ComponentProps<typeof Button>, 'className' | 'focusableWhenDisabled'> & {
  readonly busy?: boolean
  readonly tone?: 'ink' | 'grey'
  readonly className?: string
  readonly focusableWhenDisabled?: boolean
}

export function Action({
  busy = false,
  disabled,
  tone = 'ink',
  className,
  focusableWhenDisabled = true,
  ...props
}: ActionProps) {
  const base = tone === 'grey' ? 'x-action x-grey' : 'x-action'
  return (
    <Button
      {...props}
      className={className ? `${base} ${className}` : base}
      focusableWhenDisabled={focusableWhenDisabled}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    />
  )
}

type ActionLinkProps =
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

export function ActionLink({ href, download, onNavigate, children }: ActionLinkProps) {
  if (onNavigate) {
    return (
      <RoutedLink className="x-action" href={href} onNavigate={onNavigate}>
        {children}
      </RoutedLink>
    )
  }
  return (
    <a className="x-action" href={href} download={download}>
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
