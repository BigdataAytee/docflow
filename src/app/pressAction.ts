/**
 * For tests: presses one of a saved document's actions wherever it is, on the
 * page or behind More, the way a person looks for it.
 */

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const MORE = { name: 'More' }

export async function findAction(name: string | RegExp): Promise<HTMLElement> {
  const bar = await screen.findByRole('group', { name: 'Actions' })
  const there = within(bar).queryByRole('button', { name })
  if (there !== null) return there
  await userEvent.click(within(bar).getByRole('button', MORE))
  return within(await screen.findByRole('dialog', MORE)).getByRole('button', { name })
}

export const pressAction = async (name: string | RegExp): Promise<void> =>
  userEvent.click(await findAction(name))

/** Everything it offers, both places, by name. */
export async function allActions(): Promise<string[]> {
  const bar = await screen.findByRole('group', { name: 'Actions' })
  const names = within(bar).getAllByRole('button').map((b) => b.textContent ?? '')
  if (!names.includes('More')) return names
  await userEvent.click(within(bar).getByRole('button', MORE))
  const sheet = await screen.findByRole('dialog', MORE)
  names.push(...within(sheet).getAllByRole('button').map((b) => b.textContent ?? ''))
  await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
  return names.filter((name) => name !== 'More' && name !== 'Close')
}
