import { afterEach, describe, expect, it } from 'vitest'
import { holdsKeys } from '../../src/client/editable.js'

function page(dialog: 'open' | 'closed') {
  const star = document.createElement('button')
  const arms = document.createElement('div')
  arms.setAttribute('role', 'dialog')
  if (dialog === 'closed') arms.setAttribute('aria-hidden', 'true')
  document.body.append(star, arms)
  return star
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('keys the page yields', () => {
  it('yields its shortcuts while a dialog is open, even before focus has moved into it', () => {
    expect(holdsKeys(page('open'))).toBe(true)
  })

  it('takes them back once the dialog is marked closed', () => {
    expect(holdsKeys(page('closed'))).toBe(false)
  })

  it('yields them to a field being typed in', () => {
    expect(holdsKeys(document.createElement('input'))).toBe(true)
  })
})
