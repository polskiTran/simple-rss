import { type ComponentProps, type ReactNode, type Ref, useId, useState } from 'react'
import { Action, EitherLabel } from './action.js'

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

export function Labelled({
  label,
  htmlFor,
  note,
  longNote = false,
  children,
}: {
  readonly label: string
  readonly htmlFor?: string
  readonly note?: ReactNode
  readonly longNote?: boolean
  readonly children: ReactNode
}) {
  return (
    <div className="x-labelled">
      {htmlFor === undefined ? (
        <span className="x-grey">{label}</span>
      ) : (
        <label className="x-grey" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {note === undefined ? null : (
        <div className="x-field-note" data-long={longNote ? '' : undefined}>
          {note}
        </div>
      )}
    </div>
  )
}

type FormLayout = 'stack' | 'column'

interface FormFieldProps {
  readonly label: string
  readonly value: string
  readonly focused?: boolean
  readonly hint?: string | undefined
  readonly placeholder?: string | undefined
  readonly reason: string | undefined
  readonly layout?: FormLayout
  readonly longNote?: boolean
  readonly ref: Ref<HTMLInputElement>
  onChange(value: string): void
}

function FormField({
  label,
  focused = false,
  hint,
  reason,
  layout = 'stack',
  longNote = false,
  onChange,
  trailing,
  ...input
}: FormFieldProps &
  Pick<ComponentProps<typeof TextField>, 'type' | 'className' | 'autoComplete' | 'autoCapitalize'> & {
    readonly trailing?: ReactNode
  }) {
  const id = useId()
  const hintId = hint && (layout === 'column' || !reason) ? `${id}-hint` : undefined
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
  const reasonLine = reason ? (
    <p className={layout === 'column' ? 'x-gate-reason' : undefined} id={reasonId}>
      {reason}
    </p>
  ) : null
  const hintLine = hint ? (
    <p className={layout === 'column' ? 'x-gate-reason x-grey' : 'x-grey'} id={hintId}>
      {hint}
    </p>
  ) : null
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
        {reasonLine}
        {hintLine}
      </>
    )
  }
  return (
    <Labelled label={label} htmlFor={id} note={reasonLine ?? hintLine} longNote={longNote}>
      <span className="x-control">
        {field}
        {trailing}
      </span>
    </Labelled>
  )
}

function Reveal({
  label,
  layout = 'stack',
  revealed,
  onToggle,
}: {
  readonly label: string
  readonly layout?: FormLayout | undefined
  readonly revealed: boolean
  onToggle(): void
}) {
  return (
    <Action look={layout === 'column' ? 'word' : 'underlined'} tone="grey" onClick={onToggle}>
      <EitherLabel first="Show" second="Hide" showSecond={revealed} />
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
      trailing={
        <Reveal
          label={props.label}
          layout={props.layout}
          revealed={revealed}
          onToggle={() => setRevealed((shown) => !shown)}
        />
      }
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
      longNote
      trailing={
        <Reveal
          label={props.label}
          layout={props.layout}
          revealed={revealed}
          onToggle={() => setRevealed((shown) => !shown)}
        />
      }
    />
  )
}

export function CodeField(props: FormFieldProps) {
  return <FormField {...props} type="text" autoComplete="off" autoCapitalize="none" longNote />
}

export function TextAreaField({
  label,
  value,
  placeholder,
  hint,
  reason,
  rows = 4,
  maxLength,
  ref,
  onChange,
}: {
  readonly label: string
  readonly value: string
  readonly placeholder?: string | undefined
  readonly hint?: string | undefined
  readonly reason?: string | undefined
  readonly rows?: number
  readonly maxLength?: number
  readonly ref?: Ref<HTMLTextAreaElement>
  onChange(value: string): void
}) {
  const id = useId()
  const reasonId = reason ? `${id}-reason` : undefined
  const hintId = hint && !reason ? `${id}-hint` : undefined
  const note = reason ? (
    <p id={reasonId}>{reason}</p>
  ) : hint ? (
    <p className="x-grey" id={hintId}>
      {hint}
    </p>
  ) : undefined
  return (
    <Labelled label={label} htmlFor={id} note={note} longNote>
      <span className="x-control">
        <TextArea
          ref={ref}
          id={id}
          value={value}
          placeholder={placeholder}
          rows={rows}
          maxLength={maxLength}
          aria-invalid={reason ? true : undefined}
          aria-describedby={[reasonId, hintId].filter(Boolean).join(' ') || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </span>
    </Labelled>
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
    <div className="x-column-submit">
      <Action type="submit" busy={busy}>
        {children}
      </Action>
      <p role="status">{note}</p>
    </div>
  )
}
