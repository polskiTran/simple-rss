import { type ComponentProps, type Ref, useId, useState } from 'react'
import { Action } from './action.js'
import { LedgerRow } from './ledger.js'

type TextFieldType = 'text' | 'url' | 'search' | 'password' | 'email'

export function TextField({
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'className' | 'type'> & {
  readonly type?: TextFieldType
  readonly className?: string
}) {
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

type FormLayout = 'ledger' | 'column'

export function PasswordField({
  label,
  value,
  autoComplete,
  focused,
  reason,
  layout = 'ledger',
  ref,
  onChange,
}: {
  readonly label: string
  readonly value: string
  readonly autoComplete: string
  readonly focused: boolean
  readonly reason: string | undefined
  readonly layout?: FormLayout
  readonly ref: Ref<HTMLInputElement>
  onChange(value: string): void
}) {
  const id = useId()
  const [revealed, setRevealed] = useState(false)
  const input = (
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
  )
  const reveal = (
    <Action tone="grey" onClick={() => setRevealed((shown) => !shown)}>
      <span className="x-reveal">
        <span aria-hidden={revealed || undefined}>Show</span>
        <span aria-hidden={!revealed || undefined}>Hide</span>
      </span>
      <span className="visually-hidden"> {label.toLowerCase()}</span>
    </Action>
  )
  const why = reason ? (
    <p className="x-gate-reason" id={`${id}-reason`}>
      {reason}
    </p>
  ) : null
  if (layout === 'column') {
    return (
      <>
        <div className="x-column-field">
          <label className="x-grey" htmlFor={id}>
            {label}
          </label>
          {input}
          {reveal}
        </div>
        {why}
      </>
    )
  }
  return (
    <LedgerRow label={<label htmlFor={id}>{label}</label>}>
      <span className="x-gate-control">
        {input}
        {reveal}
      </span>
      {why}
    </LedgerRow>
  )
}

export function SubmitRow({
  busy,
  note,
  layout = 'ledger',
  children,
}: {
  readonly busy: boolean
  readonly note: string
  readonly layout?: FormLayout
  readonly children: string
}) {
  const submit = (
    <>
      <Action type="submit" busy={busy}>
        {children}
      </Action>
      <p role="status">{note}</p>
    </>
  )
  if (layout === 'column') return <div className="x-column-submit">{submit}</div>
  return <LedgerRow label="">{submit}</LedgerRow>
}
