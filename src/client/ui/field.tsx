import { type ComponentProps, type ReactNode, type Ref, useId, useState } from 'react'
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

interface FormFieldProps {
  readonly label: string
  readonly value: string
  readonly focused?: boolean
  readonly hint?: string | undefined
  readonly reason: string | undefined
  readonly layout?: FormLayout
  readonly ref: Ref<HTMLInputElement>
  onChange(value: string): void
}

function FormField({
  label,
  focused = false,
  hint,
  reason,
  layout = 'ledger',
  onChange,
  trailing,
  ...input
}: FormFieldProps &
  Pick<ComponentProps<typeof TextField>, 'type' | 'className' | 'autoComplete' | 'autoCapitalize'> & {
    readonly trailing?: ReactNode
  }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const reasonId = reason ? `${id}-reason` : undefined
  const field = (
    <TextField
      {...input}
      id={id}
      spellCheck={false}
      autoFocus={focused}
      aria-invalid={reason ? true : undefined}
      aria-describedby={[reasonId, hintId].filter(Boolean).join(' ') || undefined}
      onChange={(event) => onChange(event.target.value)}
    />
  )
  const notes = (
    <>
      {reason ? (
        <p className="x-gate-reason" id={reasonId}>
          {reason}
        </p>
      ) : null}
      {hint ? (
        <p className="x-gate-reason x-grey" id={hintId}>
          {hint}
        </p>
      ) : null}
    </>
  )
  if (layout === 'column') {
    return (
      <>
        <div className="x-column-field">
          <label className="x-grey" htmlFor={id}>
            {label}
          </label>
          {field}
          {trailing}
        </div>
        {notes}
      </>
    )
  }
  return (
    <LedgerRow label={<label htmlFor={id}>{label}</label>}>
      <span className="x-gate-control">
        {field}
        {trailing}
      </span>
      {notes}
    </LedgerRow>
  )
}

function Reveal({
  label,
  revealed,
  onToggle,
}: {
  readonly label: string
  readonly revealed: boolean
  onToggle(): void
}) {
  return (
    <Action tone="grey" onClick={onToggle}>
      <span className="x-reveal">
        <span aria-hidden={revealed || undefined}>Show</span>
        <span aria-hidden={!revealed || undefined}>Hide</span>
      </span>
      <span className="visually-hidden"> {label.toLowerCase()}</span>
    </Action>
  )
}

export function PasswordField(props: FormFieldProps & { readonly autoComplete: string }) {
  const [revealed, setRevealed] = useState(false)
  return (
    <FormField
      {...props}
      type={revealed ? 'text' : 'password'}
      trailing={<Reveal label={props.label} revealed={revealed} onToggle={() => setRevealed((shown) => !shown)} />}
    />
  )
}

const IGNORED_BY_PASSWORD_MANAGERS = {
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-lpignore': 'true',
  'data-form-type': 'other',
}

export function KeyField(props: FormFieldProps) {
  const [revealed, setRevealed] = useState(false)
  return (
    <FormField
      {...props}
      {...IGNORED_BY_PASSWORD_MANAGERS}
      type="text"
      {...(revealed ? {} : { className: 'x-masked' })}
      autoComplete="off"
      autoCapitalize="none"
      trailing={<Reveal label={props.label} revealed={revealed} onToggle={() => setRevealed((shown) => !shown)} />}
    />
  )
}

export function CodeField(props: FormFieldProps) {
  return <FormField {...props} type="text" autoComplete="off" autoCapitalize="none" />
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
