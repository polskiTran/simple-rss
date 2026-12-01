import { type FormEvent, useRef, useState, useTransition } from 'react'
import { type AuthStatus, MIN_SETUP_SECRET_LENGTH } from '../../shared/api.js'
import { ApiError, claimInstallation, signIn } from '../api.js'
import { useScreenTitle } from '../arrival.js'
import type { Gate } from '../authentication.js'
import { afterEdit, describeFailure, type Feedback, noteOf, reasonOn, reasonToHold } from '../password-failure.js'
import { playRefusal } from '../motion.js'
import { Action, ActionRow, PasswordField, SubmitRow } from '../ui/index.js'

export function GateScreen({ gate }: { readonly gate: Gate }) {
  return (
    <main className="x x-page">
      <div className={gate.access.kind === 'checking' ? 'x-gate-column x-waiting' : 'x-gate-column'}>
        <p className="x-gate-mark">simple</p>
        {screenFor(gate)}
      </div>
    </main>
  )
}

function screenFor(gate: Gate) {
  switch (gate.access.kind) {
    case 'checking':
      return (
        <p className="x-grey" role="status">
          Opening simple
        </p>
      )
    case 'unreachable':
    case 'unavailable':
      return <Unanswered kind={gate.access.kind} onRetry={gate.recheck} />
    case 'unclaimed':
      return <SetUp onClaimed={gate.adopt} onAlreadyClaimed={gate.recheck} />
    case 'locked':
      return <SignIn onSignedIn={gate.adopt} />
    case 'open':
      return null
  }
}

function Unanswered({ kind, onRetry }: { readonly kind: 'unreachable' | 'unavailable'; onRetry(): Promise<void> }) {
  const title = kind === 'unreachable' ? 'Can’t reach simple' : 'simple isn’t available'
  useScreenTitle(title)
  const [retrying, startRetry] = useTransition()
  return (
    <>
      <h1 className="x-grey">{title}</h1>
      <p className="x-grey">
        {kind === 'unreachable'
          ? 'Check the connection. simple retries once it’s back.'
          : 'Its server answered with an error. simple keeps retrying.'}
      </p>
      <div className="x-gate-body">
        <ActionRow>
          <Action busy={retrying} onClick={() => startRetry(onRetry)}>
            {retrying ? 'Retrying' : 'Retry'}
          </Action>
        </ActionRow>
      </div>
    </>
  )
}

function SignIn({ onSignedIn }: { onSignedIn(status: AuthStatus): void }) {
  useScreenTitle('Sign in')
  const [password, setPassword] = useState('')
  const [feedback, setFeedback] = useState<Feedback<'password'>>()
  const [signingIn, startSigningIn] = useTransition()
  const input = useRef<HTMLInputElement>(null)

  const refuse = (reason: string) => {
    setFeedback({ field: 'password', reason })
    input.current?.focus()
    playRefusal(input.current?.parentElement ?? null)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (signingIn) return
    if (password === '') {
      refuse('Enter your password.')
      return
    }
    setFeedback(undefined)
    startSigningIn(async () => {
      try {
        onSignedIn(await signIn(password))
      } catch (failure) {
        setPassword('')
        if (failure instanceof ApiError && failure.code === 'invalid_credentials') refuse(describeFailure(failure))
        else setFeedback({ note: describeFailure(failure) })
      }
    })
  }

  return (
    <>
      <h1 className="x-grey">Enter the password for this installation.</h1>
      <form aria-label="Sign in" className="x-gate-body" noValidate onSubmit={submit}>
        <PasswordField
          ref={input}
          label="Password"
          value={password}
          autoComplete="current-password"
          focused
          layout="column"
          reason={reasonOn(feedback, 'password')}
          onChange={(value) => {
            setPassword(value)
            setFeedback(afterEdit)
          }}
        />
        <SubmitRow busy={signingIn} note={noteOf(feedback)} layout="column">
          {signingIn ? 'Signing in' : 'Sign in'}
        </SubmitRow>
      </form>
    </>
  )
}

type SetupField = 'secret' | 'password' | 'confirmation'

function SetUp({ onClaimed, onAlreadyClaimed }: { onClaimed(status: AuthStatus): void; onAlreadyClaimed(): void }) {
  useScreenTitle('Set up')
  const [values, setValues] = useState<Record<SetupField, string>>({ secret: '', password: '', confirmation: '' })
  const [feedback, setFeedback] = useState<Feedback<SetupField>>()
  const [claiming, startClaiming] = useTransition()
  const inputs = {
    secret: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
    confirmation: useRef<HTMLInputElement>(null),
  }

  const refuse = (field: SetupField, reason: string) => {
    setFeedback({ field, reason })
    inputs[field].current?.focus()
    playRefusal(inputs[field].current?.parentElement ?? null)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (claiming) return
    if (values.secret === '') {
      refuse('secret', 'Enter the setup secret this installation was deployed with.')
      return
    }
    const hold = reasonToHold(values.password, values.confirmation)
    if (hold) {
      refuse(hold.field, hold.reason)
      return
    }
    setFeedback(undefined)
    startClaiming(async () => {
      try {
        onClaimed(await claimInstallation(values.secret, values.password))
      } catch (failure) {
        if (!(failure instanceof ApiError)) setFeedback({ note: describeFailure(failure) })
        else if (failure.code === 'already_claimed') onAlreadyClaimed()
        else if (failure.code === 'invalid_credentials') refuse('secret', 'That setup secret isn’t right.')
        else if (failure.code === 'setup_unavailable')
          setFeedback({
            note: `Setup needs SETUP_SECRET set to at least ${MIN_SETUP_SECRET_LENGTH} characters. Set it, then restart simple.`,
          })
        else setFeedback({ note: describeFailure(failure) })
      }
    })
  }

  const field = (name: SetupField, label: string, autoComplete: string) => (
    <PasswordField
      ref={inputs[name]}
      label={label}
      value={values[name]}
      autoComplete={autoComplete}
      focused={name === 'secret'}
      layout="column"
      reason={reasonOn(feedback, name)}
      onChange={(value) => {
        setValues((current) => ({ ...current, [name]: value }))
        setFeedback(afterEdit)
      }}
    />
  )

  return (
    <>
      <h1 className="x-grey">Claim this installation with the setup secret it was deployed with.</h1>
      <form aria-label="Claim this installation" className="x-gate-body" noValidate onSubmit={submit}>
        {field('secret', 'Setup secret', 'off')}
        {field('password', 'Password', 'new-password')}
        {field('confirmation', 'Confirm password', 'new-password')}
        <SubmitRow busy={claiming} note={noteOf(feedback)} layout="column">
          {claiming ? 'Claiming' : 'Claim installation'}
        </SubmitRow>
      </form>
    </>
  )
}
