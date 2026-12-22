import { type FormEvent, useId, useRef, useState, useTransition } from 'react'
import { type AuthStatus, DEFAULT_MODEL, type ModelAccess } from '../../shared/api.js'
import {
  ApiError,
  changePassword,
  fetchInstallationPreferences,
  fetchModelAccess,
  removeModelAccess,
  saveModelAccess,
  signOut,
  updateInstallationTimezone,
} from '../api.js'
import { APPEARANCE_OPTIONS, type Appearance, chooseAppearance, storedAppearance } from '../appearance.js'
import { useScreenTitle } from '../arrival.js'
import { VersionNote } from '../components/version-note.js'
import { type ModelAccessField, modelAccessFailure } from '../model-access-failure.js'
import { afterEdit, describeFailure, type Feedback, noteOf, reasonOn, reasonToHold } from '../password-failure.js'
import { timezoneFailure, timezoneOptions } from '../timezone.js'
import {
  Action,
  ActionLink,
  ActionRow,
  CodeField,
  Confirmation,
  InlineStatus,
  KeyField,
  Ledger,
  LedgerRow,
  LoadFailure,
  Options,
  PasswordField,
  SelectField,
  Skeleton,
  SubmitRow,
} from '../ui/index.js'
import { useResource } from '../use-resource.js'

const APPEARANCE_LABELS = { system: 'System', light: 'Light', dark: 'Dark' } as const satisfies Record<
  Appearance,
  string
>

export function SettingsScreen({
  onAccessChanged,
  onReadingChanged,
}: {
  onAccessChanged(status: AuthStatus): void
  onReadingChanged(): void
}) {
  useScreenTitle('Settings')
  const [appearance, setAppearance] = useState(storedAppearance)
  const [changing, setChanging] = useState(false)
  const [leaving, startLeaving] = useTransition()
  const [leaveFailure, setLeaveFailure] = useState('')

  const leave = () => {
    if (leaving) return
    setLeaveFailure('')
    startLeaving(async () => {
      try {
        await signOut()
        onAccessChanged({ claimed: true, authenticated: false })
      } catch {
        setLeaveFailure('Couldn’t sign out. Try again in a moment.')
      }
    })
  }

  return (
    <div>
      <Ledger>
        <h1 className="visually-hidden">Settings</h1>
        <LedgerRow label="Theme" mobile="side">
          <Options
            label="Theme"
            options={APPEARANCE_OPTIONS.map((option) => ({ value: option, label: APPEARANCE_LABELS[option] }))}
            value={appearance}
            onChange={(option) => {
              chooseAppearance(option)
              setAppearance(option)
            }}
          />
        </LedgerRow>
        <Timezone onChanged={onReadingChanged} />
        <Stories onChanged={onReadingChanged} />
        <LedgerRow label="Export">
          <ActionRow>
            <ActionLink href="/api/subscriptions/export" download="subscriptions.opml">
              Subscriptions as OPML
            </ActionLink>
            <ActionLink href="/api/export" download="simple-rss-export.json">
              Everything as JSON
            </ActionLink>
          </ActionRow>
        </LedgerRow>
        <LedgerRow label="Account">
          <ActionRow>
            <Action aria-expanded={changing} onClick={() => setChanging((shown) => !shown)}>
              Change password
            </Action>
            <Action busy={leaving} onClick={leave}>
              {leaving ? 'Signing out' : 'Sign out'}
            </Action>
          </ActionRow>
          <InlineStatus message={leaveFailure} />
        </LedgerRow>
        {changing ? <PasswordForm onChanged={onAccessChanged} /> : null}
        <LedgerRow label="Version" mobile="side">
          simple <VersionNote />
        </LedgerRow>
      </Ledger>
    </div>
  )
}

function Timezone({ onChanged }: { onChanged(): void }) {
  const id = useId()
  const [preferences, { set, retry }] = useResource('preferences', fetchInstallationPreferences)
  const [saving, startSaving] = useTransition()
  const [failure, setFailure] = useState('')

  if (preferences.kind !== 'loaded') {
    return (
      <LedgerRow label="Timezone">
        {preferences.kind === 'loading' ? (
          <Skeleton shape="field" label="Loading the timezone" />
        ) : (
          <LoadFailure subject="The timezone" kind={preferences.kind} onRetry={retry} />
        )}
      </LedgerRow>
    )
  }

  const held = preferences.value.timezone
  const change = (chosen: string) => {
    if (saving) return
    setFailure('')
    set((current) => ({ ...current, timezone: chosen }))
    startSaving(async () => {
      try {
        const updated = await updateInstallationTimezone(chosen)
        set(() => updated)
        onChanged()
      } catch (error) {
        set((current) => ({ ...current, timezone: held }))
        setFailure(timezoneFailure(error))
      }
    })
  }

  return (
    <LedgerRow label={<label htmlFor={id}>Timezone</label>}>
      <SelectField
        id={id}
        value={held}
        aria-busy={saving}
        options={timezoneOptions(held)}
        onChange={(event) => change(event.target.value)}
      />
      <InlineStatus message={failure} />
    </LedgerRow>
  )
}

function Stories({ onChanged }: { onChanged(): void }) {
  const [access, { set, retry }] = useResource('model-access', fetchModelAccess)
  const [open, setOpen] = useState<'form' | 'removal'>()
  const [removing, startRemoving] = useTransition()
  const [failure, setFailure] = useState('')
  const opener = useRef<HTMLButtonElement>(null)
  const remover = useRef<HTMLButtonElement>(null)

  if (access.kind !== 'loaded') {
    return (
      <LedgerRow label="Stories">
        {access.kind === 'loading' ? (
          <Skeleton shape="text" lines={2} label="Loading the OpenRouter key and model" />
        ) : (
          <LoadFailure subject="The OpenRouter key and model" kind={access.kind} onRetry={retry} />
        )}
      </LedgerRow>
    )
  }

  const held = access.value
  const toggle = (part: 'form' | 'removal') => {
    setFailure('')
    setOpen((shown) => (shown === part ? undefined : part))
  }
  const settle = (updated: ModelAccess) => {
    set(() => updated)
    onChanged()
    setOpen(undefined)
    opener.current?.focus()
  }
  const keep = () => {
    setOpen(undefined)
    remover.current?.focus()
  }
  const remove = () => {
    if (removing) return
    startRemoving(async () => {
      try {
        settle(await removeModelAccess())
      } catch {
        setFailure('The key couldn’t be removed. Try again in a moment.')
        keep()
      }
    })
  }

  return (
    <>
      <LedgerRow label="Stories">
        <p className="x-grey">
          {held.kind === 'configured'
            ? `Key ending ${held.keyEnding}, ${held.model}`
            : 'Needs an OpenRouter key and a model.'}
        </p>
        <ActionRow>
          <Action ref={opener} aria-expanded={open === 'form'} disabled={removing} onClick={() => toggle('form')}>
            {held.kind === 'configured' ? 'Replace' : 'Add a key'}
          </Action>
          {held.kind === 'configured' ? (
            <Action
              ref={remover}
              aria-expanded={open === 'removal'}
              disabled={removing}
              onClick={() => toggle('removal')}
            >
              Remove
            </Action>
          ) : null}
        </ActionRow>
        <InlineStatus message={failure} />
      </LedgerRow>
      {open === 'form' ? <ModelAccessForm held={held} onSaved={settle} /> : null}
      {open === 'removal' && held.kind === 'configured' ? (
        <Confirmation
          consequence="This deletes the key here, not at OpenRouter. OpenRouter shows a key only once, so you may need a new one to use Stories again."
          busy={removing}
          onConfirm={remove}
          onCancel={keep}
        >
          {removing ? 'Removing' : `Remove the key ending ${held.keyEnding}`}
        </Confirmation>
      ) : null}
    </>
  )
}

function ModelAccessForm({ held, onSaved }: { readonly held: ModelAccess; onSaved(access: ModelAccess): void }) {
  const [key, setKey] = useState('')
  const [model, setModel] = useState(held.kind === 'configured' ? held.model : DEFAULT_MODEL)
  const [feedback, setFeedback] = useState<Feedback<ModelAccessField>>()
  const [saving, startSaving] = useTransition()
  const privacy = useId()
  const inputs = { key: useRef<HTMLInputElement>(null), model: useRef<HTMLInputElement>(null) }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setFeedback(undefined)
    startSaving(async () => {
      try {
        onSaved(await saveModelAccess(model, key.trim() === '' ? undefined : key))
      } catch (cause) {
        const failure = modelAccessFailure(cause)
        setFeedback(failure)
        if ('field' in failure) inputs[failure.field].current?.focus()
      }
    })
  }

  return (
    <form aria-label="OpenRouter key and model" aria-describedby={privacy} noValidate onSubmit={submit}>
      <LedgerRow label="">
        <p className="x-grey" id={privacy}>
          Once a key is set, the title, opening text and Feed of each new Feed Item go to OpenRouter and the model you
          name. Set a credit limit on the key at OpenRouter.
        </p>
      </LedgerRow>
      <KeyField
        ref={inputs.key}
        label="Key"
        value={key}
        focused
        hint={held.kind === 'configured' ? `Leave the key empty to keep the one ending ${held.keyEnding}.` : undefined}
        reason={reasonOn(feedback, 'key')}
        onChange={(value) => {
          setKey(value)
          setFeedback(afterEdit)
        }}
      />
      <CodeField
        ref={inputs.model}
        label="Model"
        value={model}
        reason={reasonOn(feedback, 'model')}
        onChange={(value) => {
          setModel(value)
          setFeedback(afterEdit)
        }}
      />
      <SubmitRow busy={saving} note={noteOf(feedback)}>
        {saving ? 'Checking' : 'Check and save'}
      </SubmitRow>
    </form>
  )
}

type PasswordFieldName = 'current' | 'password' | 'confirmation'

function PasswordForm({ onChanged }: { onChanged(status: AuthStatus): void }) {
  const [values, setValues] = useState<Record<PasswordFieldName, string>>({
    current: '',
    password: '',
    confirmation: '',
  })
  const [feedback, setFeedback] = useState<Feedback<PasswordFieldName>>()
  const [saving, startSaving] = useTransition()
  const inputs = {
    current: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
    confirmation: useRef<HTMLInputElement>(null),
  }

  const refuse = (field: PasswordFieldName, reason: string) => {
    setFeedback({ field, reason })
    inputs[field].current?.focus()
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    if (values.current === '') {
      refuse('current', 'Enter your current password.')
      return
    }
    const hold = reasonToHold(values.password, values.confirmation)
    if (hold) {
      refuse(hold.field, hold.reason)
      return
    }
    setFeedback(undefined)
    startSaving(async () => {
      try {
        onChanged(await changePassword(values.current, values.password))
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === 'invalid_credentials')
          refuse('current', describeFailure(failure))
        else setFeedback({ note: describeFailure(failure) })
      }
    })
  }

  const field = (name: PasswordFieldName, label: string, autoComplete: string) => (
    <PasswordField
      ref={inputs[name]}
      label={label}
      value={values[name]}
      autoComplete={autoComplete}
      focused={name === 'current'}
      reason={reasonOn(feedback, name)}
      onChange={(value) => {
        setValues((current) => ({ ...current, [name]: value }))
        setFeedback(afterEdit)
      }}
    />
  )

  return (
    <form aria-label="Change password" noValidate onSubmit={submit}>
      <LedgerRow label="">
        <p className="x-grey">Changing it signs out every device, including this one.</p>
      </LedgerRow>
      {field('current', 'Current password', 'current-password')}
      {field('password', 'New password', 'new-password')}
      {field('confirmation', 'Confirm new password', 'new-password')}
      <SubmitRow busy={saving} note={noteOf(feedback)}>
        {saving ? 'Changing' : 'Change password'}
      </SubmitRow>
    </form>
  )
}
