import { type FormEvent, useId, useRef, useState, useTransition } from 'react'
import { flushSync } from 'react-dom'
import {
  type AuthStatus,
  DEFAULT_MODEL,
  MAX_STORIES_PRIORITIES_LENGTH,
  MIN_PASSWORD_LENGTH,
  type ModelAccess,
} from '../../shared/api.js'
import {
  ApiError,
  changePassword,
  fetchInstallationPreferences,
  fetchModelAccess,
  fetchStoriesPriorities,
  removeModelAccess,
  saveModelAccess,
  signOut,
  updateInstallationTimezone,
  updateStoriesPriorities,
} from '../api.js'
import { APPEARANCE_OPTIONS, type Appearance, chooseAppearance, storedAppearance } from '../appearance.js'
import { useScreenTitle } from '../arrival.js'
import { VersionNote } from '../components/version-note.js'
import { type ModelAccessField, modelAccessFailure } from '../model-access-failure.js'
import { afterEdit, describeFailure, type Feedback, noteOf, reasonOn, reasonToHold } from '../password-failure.js'
import { SETTINGS_PAGES, type SettingsPage, settingsPath } from '../routing.js'
import { useStoredChoice } from '../stored-choice.js'
import {
  chooseReadingTextSize,
  chooseUiTextSize,
  READING_TEXT_SIZE,
  TEXT_SIZE_LABELS,
  TEXT_SIZE_OPTIONS,
  UI_TEXT_SIZE,
} from '../text-size.js'
import { timezoneFailure, timezoneOptions } from '../timezone.js'
import {
  Action,
  ActionCell,
  ActionLink,
  ActionRow,
  CodeField,
  Confirmation,
  InlineStatus,
  KeyField,
  Labelled,
  LoadFailure,
  Options,
  PasswordField,
  RoutedLink,
  SelectField,
  Skeleton,
  TextAreaField,
} from '../ui/index.js'
import { useResource } from '../use-resource.js'

const PAGE_LABELS = {
  reading: 'Reading',
  stories: 'Stories',
  export: 'Export',
  account: 'Account',
} as const satisfies Record<SettingsPage, string>

const APPEARANCE_LABELS = { system: 'System', light: 'Light', dark: 'Dark' } as const satisfies Record<
  Appearance,
  string
>

interface SettingsScreenProps {
  readonly page: SettingsPage
  onPage(page: SettingsPage): void
  onAccessChanged(status: AuthStatus): void
  onReadingChanged(): void
}

export function SettingsScreen({ page, onPage, onAccessChanged, onReadingChanged }: SettingsScreenProps) {
  useScreenTitle(page === 'reading' ? 'Settings' : `${PAGE_LABELS[page]} settings`)
  const heading = useId()

  return (
    <div className="x-grid x-settings">
      <ActionCell
        name="Settings"
        colophon={{
          byline: 'Made with intention by',
          author: 'Tiep',
          sourceLabel: 'Source on GitHub',
          sourceHref: 'https://github.com/polskiTran/simple-rss',
        }}
      />
      <h1 className="visually-hidden">Settings</h1>
      <nav className="x-settings-pages" aria-label="Settings">
        <ul className="x-settings-list">
          {SETTINGS_PAGES.map((offered) => (
            <li key={offered}>
              <RoutedLink
                className="x-place"
                href={settingsPath(offered)}
                aria-current={offered === page ? 'page' : undefined}
                onNavigate={() => onPage(offered)}
              >
                {PAGE_LABELS[offered]}
              </RoutedLink>
            </li>
          ))}
        </ul>
      </nav>
      <section className="x-settings-page" aria-labelledby={heading}>
        <h2 className="visually-hidden" id={heading}>
          {PAGE_LABELS[page]}
        </h2>
        {pageFor(page, { onAccessChanged, onReadingChanged })}
      </section>
      <p className="x-settings-version x-grey">
        simple <VersionNote />
      </p>
    </div>
  )
}

function pageFor(
  page: SettingsPage,
  { onAccessChanged, onReadingChanged }: Pick<SettingsScreenProps, 'onAccessChanged' | 'onReadingChanged'>,
) {
  switch (page) {
    case 'reading':
      return (
        <>
          <Theme />
          <InterfaceTextSize />
          <ReadingTextSize />
          <Timezone onChanged={onReadingChanged} />
        </>
      )
    case 'stories':
      return <Stories onChanged={onReadingChanged} />
    case 'export':
      return <Export />
    case 'account':
      return (
        <>
          <SignOut onLeft={onAccessChanged} />
          <PasswordForm onChanged={onAccessChanged} />
        </>
      )
  }
}

function Theme() {
  const [appearance, setAppearance] = useState(storedAppearance)
  return (
    <Labelled label="Theme">
      <Options
        label="Theme"
        look="segments"
        options={APPEARANCE_OPTIONS.map((option) => ({ value: option, label: APPEARANCE_LABELS[option] }))}
        value={appearance}
        onChange={(option) => {
          chooseAppearance(option)
          setAppearance(option)
        }}
      />
    </Labelled>
  )
}

function InterfaceTextSize() {
  const size = useStoredChoice(UI_TEXT_SIZE)
  return (
    <Labelled label="Interface text">
      <Options
        label="Interface text"
        look="segments"
        options={TEXT_SIZE_OPTIONS.map((option) => ({ value: option, label: TEXT_SIZE_LABELS[option] }))}
        value={size}
        onChange={chooseUiTextSize}
      />
    </Labelled>
  )
}

function ReadingTextSize() {
  const size = useStoredChoice(READING_TEXT_SIZE)
  return (
    <Labelled label="Reading text">
      <Options
        label="Reading text"
        look="segments"
        options={TEXT_SIZE_OPTIONS.map((option) => ({ value: option, label: TEXT_SIZE_LABELS[option] }))}
        value={size}
        onChange={chooseReadingTextSize}
      />
    </Labelled>
  )
}

function Export() {
  return (
    <>
      <div className="x-settings-form">
        <ActionRow>
          <ActionLink look="tonal" href="/api/subscriptions/export" download="subscriptions.opml">
            Subscriptions as OPML
          </ActionLink>
        </ActionRow>
        <p className="x-grey">Opens in another RSS reader.</p>
      </div>
      <div className="x-settings-form">
        <ActionRow>
          <ActionLink look="tonal" href="/api/export" download="simple-rss-export.json">
            Everything as JSON
          </ActionLink>
        </ActionRow>
        <p className="x-grey">Every Feed and Feed Item, and what you saved.</p>
      </div>
    </>
  )
}

function SignOut({ onLeft }: { onLeft(status: AuthStatus): void }) {
  const [leaving, startLeaving] = useTransition()
  const [failure, setFailure] = useState('')

  const leave = () => {
    if (leaving) return
    setFailure('')
    startLeaving(async () => {
      try {
        await signOut()
        onLeft({ claimed: true, authenticated: false })
      } catch {
        setFailure('Couldn’t sign out. Try again in a moment.')
      }
    })
  }

  return (
    <div className="x-settings-form">
      <ActionRow>
        <Action look="tonal" busy={leaving} busyLabel="Signing out" onClick={leave}>
          Sign out
        </Action>
      </ActionRow>
      <InlineStatus grey={failure === ''} message={failure || 'Other devices stay signed in.'} />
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
      <Labelled label="Timezone" note="">
        {preferences.kind === 'loading' ? (
          <Skeleton shape="field" label="Loading the timezone" />
        ) : (
          <p>
            <LoadFailure subject="The timezone" kind={preferences.kind} onRetry={retry} />
          </p>
        )}
      </Labelled>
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
    <Labelled label="Timezone" htmlFor={id} note={<InlineStatus message={failure} />}>
      <SelectField
        id={id}
        value={held}
        aria-busy={saving}
        options={timezoneOptions(held)}
        onChange={(event) => change(event.target.value)}
      />
    </Labelled>
  )
}

const PRIVACY =
  'Once a key is set, the title, opening text and Feed of each new Feed Item go to OpenRouter and the model you name. Set a credit limit on the key at OpenRouter.'

function Stories({ onChanged }: { onChanged(): void }) {
  const [access, { set, retry }] = useResource('model-access', fetchModelAccess)
  const [priorities, { set: setPriorities, retry: retryPriorities }] = useResource(
    'stories-priorities',
    fetchStoriesPriorities,
  )

  return (
    <>
      {access.kind === 'loaded' ? (
        <ModelAccessForm
          held={access.value}
          onSettled={(updated) => {
            set(() => updated)
            onChanged()
          }}
        />
      ) : (
        <div className="x-settings-form">
          <p className="x-grey">{PRIVACY}</p>
          {access.kind === 'loading' ? (
            <>
              <Labelled label="Key" note="" longNote>
                <Skeleton shape="field" label="Loading the OpenRouter key" />
              </Labelled>
              <Labelled label="Model" note="" longNote>
                <Skeleton shape="field" label="Loading the model" />
              </Labelled>
            </>
          ) : (
            <p>
              <LoadFailure subject="The OpenRouter key and model" kind={access.kind} onRetry={retry} />
            </p>
          )}
        </div>
      )}
      {priorities.kind === 'loaded' ? (
        <StoriesPrioritiesForm
          held={priorities.value.priorities}
          onSettled={(updated) => setPriorities(() => ({ priorities: updated }))}
        />
      ) : priorities.kind === 'loading' ? (
        <div className="x-settings-form">
          <Labelled label="Priorities" note="" longNote>
            <Skeleton shape="field" label="Loading your Stories priorities" />
          </Labelled>
        </div>
      ) : (
        <div className="x-settings-form">
          <p>
            <LoadFailure subject="Your Stories priorities" kind={priorities.kind} onRetry={retryPriorities} />
          </p>
        </div>
      )}
    </>
  )
}

function StoriesPrioritiesForm({
  held,
  onSettled,
}: {
  readonly held: string | null
  onSettled(priorities: string | null): void
}) {
  const [draft, setDraft] = useState(held ?? '')
  const [outcome, setOutcome] = useState('')
  const [reason, setReason] = useState<string>()
  const [saving, startSaving] = useTransition()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setOutcome('')
    setReason(undefined)
    const trimmed = draft.trim()
    startSaving(async () => {
      try {
        const updated = await updateStoriesPriorities(trimmed === '' ? null : trimmed)
        setDraft(updated.priorities ?? '')
        onSettled(updated.priorities)
        setOutcome(updated.priorities ? 'Saved. Applied on the next sort.' : 'Priorities cleared.')
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === 'invalid_request') {
          setReason(`Keep priorities under ${MAX_STORIES_PRIORITIES_LENGTH.toLocaleString('en-GB')} characters.`)
        } else {
          setOutcome('Couldn’t save priorities. Try again in a moment.')
        }
      }
    })
  }

  return (
    <form className="x-settings-form" aria-label="Stories priorities" noValidate onSubmit={submit}>
      <TextAreaField
        label="Priorities"
        value={draft}
        placeholder="e.g. Surface long essays from quiet blogs, distributed systems, and security research; downplay funding rounds."
        hint="Plain English guidance for Overview and Standouts. Applied on the next sort."
        reason={reason}
        rows={3}
        maxLength={MAX_STORIES_PRIORITIES_LENGTH}
        onChange={(value) => {
          setDraft(value)
          setOutcome('')
          setReason(undefined)
        }}
      />
      <ActionRow>
        <Action look="filled" type="submit" busy={saving} busyLabel="Saving">
          Save priorities
        </Action>
      </ActionRow>
      <InlineStatus message={outcome} />
    </form>
  )
}

function ModelAccessForm({ held, onSettled }: { readonly held: ModelAccess; onSettled(access: ModelAccess): void }) {
  const [key, setKey] = useState('')
  const [model, setModel] = useState(held.kind === 'configured' ? held.model : DEFAULT_MODEL)
  const [feedback, setFeedback] = useState<Feedback<ModelAccessField>>()
  const [outcome, setOutcome] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [saving, startSaving] = useTransition()
  const [removing, startRemoving] = useTransition()
  const privacy = useId()
  const remover = useRef<HTMLButtonElement>(null)
  const inputs = { key: useRef<HTMLInputElement>(null), model: useRef<HTMLInputElement>(null) }

  const edited = () => {
    setOutcome('')
    setFeedback(afterEdit)
  }
  const settle = (updated: ModelAccess, said: string) => {
    onSettled(updated)
    setKey('')
    setModel(updated.kind === 'configured' ? updated.model : DEFAULT_MODEL)
    setOutcome(said)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setFeedback(undefined)
    setOutcome('')
    startSaving(async () => {
      try {
        settle(await saveModelAccess(model, key.trim() === '' ? undefined : key), 'Checked and saved.')
      } catch (cause) {
        const failure = modelAccessFailure(cause)
        setFeedback(failure)
        if ('field' in failure) inputs[failure.field].current?.focus()
      }
    })
  }
  const keep = () => {
    flushSync(() => setConfirming(false))
    remover.current?.focus()
  }
  const remove = () => {
    if (removing) return
    startRemoving(async () => {
      try {
        const updated = await removeModelAccess()
        setConfirming(false)
        settle(updated, 'Key removed.')
        inputs.key.current?.focus()
      } catch {
        setOutcome('The key couldn’t be removed. Try again in a moment.')
        keep()
      }
    })
  }

  return (
    <form
      className="x-settings-form"
      aria-label="OpenRouter key and model"
      aria-describedby={privacy}
      noValidate
      onSubmit={submit}
    >
      <p className="x-grey" id={privacy}>
        {PRIVACY}
      </p>
      <KeyField
        ref={inputs.key}
        label="Key"
        value={key}
        placeholder={held.kind === 'configured' ? `•••••••• ${held.keyEnding}` : undefined}
        hint={
          held.kind === 'configured'
            ? `Leave the key empty to keep the one ending ${held.keyEnding}.`
            : 'Stories need a key from OpenRouter.'
        }
        reason={reasonOn(feedback, 'key')}
        onChange={(value) => {
          setKey(value)
          edited()
        }}
      />
      <CodeField
        ref={inputs.model}
        label="Model"
        value={model}
        hint={`The publisher and the model, such as ${DEFAULT_MODEL}.`}
        reason={reasonOn(feedback, 'model')}
        onChange={(value) => {
          setModel(value)
          edited()
        }}
      />
      {confirming && held.kind === 'configured' ? (
        <Confirmation
          consequence="This deletes the key here, not at OpenRouter. OpenRouter shows a key only once, so you may need a new one to use Stories again."
          layout="form"
          busy={removing}
          busyLabel="Removing"
          onConfirm={remove}
          onCancel={keep}
        >
          Remove the key ending {held.keyEnding}
        </Confirmation>
      ) : (
        <ActionRow>
          <Action look="filled" type="submit" busy={saving} busyLabel="Checking">
            Check and save
          </Action>
          {held.kind === 'configured' ? (
            <Action
              ref={remover}
              look="tonal"
              disabled={saving}
              onClick={() => {
                setOutcome('')
                setConfirming(true)
              }}
            >
              Remove key
            </Action>
          ) : null}
        </ActionRow>
      )}
      <InlineStatus message={outcome || noteOf(feedback)} />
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
      hint={name === 'password' ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
      reason={reasonOn(feedback, name)}
      onChange={(value) => {
        setValues((current) => ({ ...current, [name]: value }))
        setFeedback(afterEdit)
      }}
    />
  )

  return (
    <form className="x-settings-form" aria-label="Change password" noValidate onSubmit={submit}>
      <p className="x-grey">Changing your password signs out every device, including this one.</p>
      {field('current', 'Current password', 'current-password')}
      {field('password', 'New password', 'new-password')}
      {field('confirmation', 'Confirm new password', 'new-password')}
      <ActionRow>
        <Action look="filled" type="submit" busy={saving} busyLabel="Changing">
          Change password
        </Action>
      </ActionRow>
      <InlineStatus message={noteOf(feedback)} />
    </form>
  )
}
