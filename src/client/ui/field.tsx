import { type ComponentProps, type Ref, useId, useState } from 'react'
import { Action } from './action.js'
import { LedgerRow } from './ledger.js'

export function TextField({
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'className'> & { readonly className?: string }) {
  return <input {...props} className={className ? `x-field ${className}` : 'x-field'} />
}

export function TextArea({
  className,
  ...props
}: Omit<ComponentProps<'textarea'>, 'className'> & { readonly className?: string }) {
  return <textarea {...props} className={className ? `x-field ${className}` : 'x-field'} />
}

export function SelectField({
  options,
  className,
  ...props
}: Omit<ComponentProps<'select'>, 'className' | 'children'> & {
  readonly options: readonly string[]
  readonly className?: string
}) {
  return (
    <select {...props} className={className ? `x-select ${className}` : 'x-select'}>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}

export function PasswordField({
  label,
  value,
  autoComplete,
  focused,
  reason,
  ref,
  onChange,
}: {
  readonly label: string
  readonly value: string
  readonly autoComplete: string
  readonly focused: boolean
  readonly reason: string | undefined
  readonly ref: Ref<HTMLInputElement>
  onChange(value: string): void
}) {
  const id = useId()
  const [revealed, setRevealed] = useState(false)
  return (
    <LedgerRow label={<label htmlFor={id}>{label}</label>}>
      <span className="x-gate-control">
        <TextField
          ref={ref}
          id={id}
          type={revealed ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          spellCheck={false}
          autoFocus={focused}
          aria-invalid={reason ? true : undefined}
          aria-describedby={reason ? `${id}-reason` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <Action tone="grey" onClick={() => setRevealed((shown) => !shown)}>
          {revealed ? 'Hide' : 'Show'}
          <span className="visually-hidden"> {label.toLowerCase()}</span>
        </Action>
      </span>
      {reason ? (
        <p className="x-gate-reason" id={`${id}-reason`}>
          {reason}
        </p>
      ) : null}
    </LedgerRow>
  )
}

export function SubmitRow({
  busy,
  note,
  children,
}: {
  readonly busy: boolean
  readonly note: string
  readonly children: string
}) {
  return (
    <LedgerRow label="">
      <Action type="submit" busy={busy}>
        {children}
      </Action>
      <p role="status">{note}</p>
    </LedgerRow>
  )
}
