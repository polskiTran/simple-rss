import { screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

export async function openCell(user: UserEvent, name: string): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: `${name} options` }))
  return screen.getByRole('dialog', { name: `${name} options` })
}

export async function chooseInCell(user: UserEvent, name: string, word: string): Promise<void> {
  const cell = await openCell(user, name)
  await user.click(within(cell).getByRole('button', { name: word }))
  await user.keyboard('{Escape}')
}
