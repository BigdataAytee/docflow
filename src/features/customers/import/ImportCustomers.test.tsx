/** A list they already have, into the app: seen first, and nobody twice. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { App } from '../../../app/App'
import { DEV_COMPANY_ID, devState } from '../../../app/seed'
import { createMemoryRepositories } from '../../../data/repositories'
import { readList } from './read'

const numbered = (column: number): string => `Column ${column}`
const csv = (text: string | Uint8Array<ArrayBuffer>, name = 'customers.csv'): File => new File([text], name)

describe('reading a list', () => {
  it('finds the headings under a title, whatever is between the columns', async () => {
    const list = await readList(csv('Customer list 2026\n\nClient Name;Phone\nOkoro & Sons;0803 111 2222\n'), numbered)
    expect(list).toEqual({ headers: ['Client Name', 'Phone'], rows: [['Okoro & Sons', '0803 111 2222']] })
  })
  it('loses nobody when there are no headings', async () => {
    const list = await readList(csv('Okoro & Sons,0803 111 2222\nBisi Foods,0805 333 4444\n'), numbered)
    expect(list?.headers).toEqual(['Column 1', 'Column 2'])
    expect(list?.rows).toHaveLength(2)
  })
  it('reads what Excel on Windows saves as CSV', async () => {
    const list = await readList(csv(new Uint8Array([...'Name\nCaf'].map((c) => c.charCodeAt(0)).concat(0xe9))), numbered)
    expect(list?.rows).toEqual([['Café']])
  })
  it('says there is none in a picture, an empty file or a heading alone', async () => {
    for (const file of [csv(new Uint8Array([0x89, 0x50, 0, 0, 1])), csv(''), csv('Name,Phone\n')]) expect(await readList(file, numbered)).toBeNull()
  })
})

const open = () => {
  const state = devState(DEV_COMPANY_ID)
  // One with no name is still being set up.
  state.companies[0] = { ...state.companies[0]!, name: 'Sola Ventures' }
  state.customers = [{ id: 'c0', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Okoro and Sons Ltd', phone: '+234 803 111 2222', labels: ['vip'] }]
  const repositories = createMemoryRepositories(state)
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath="/customers" />)
  return repositories
}
const choose = async (text: string): Promise<void> => {
  await screen.findByText('Okoro and Sons Ltd')
  fireEvent.change(document.querySelector('input[type=file][accept*=".csv"]')!, { target: { files: [csv(text)] } })
}

describe('adding them', () => {
  const LIST = 'Name,Phone,Town\nOkoro & Sons,0803 111 2222,Lagos\nBisi Foods,0805 333 4444,Ibadan\nBISI FOODS,,\n,0809 999 0000,\n'

  it('shows who is new before writing, adds them, and leaves who is here alone', async () => {
    const repositories = open()
    await choose(LIST)
    const sheet = await screen.findByRole('dialog', { name: 'Add from a spreadsheet' })
    expect(within(sheet).getByText('New customers: 1')).toBeInTheDocument()
    expect(within(sheet).getByText('Bisi Foods · 0805 333 4444')).toBeInTheDocument()
    expect(within(sheet).getByText('Already here, and left as they are: 2')).toBeInTheDocument()
    expect(within(sheet).getByText('Left out, because they have no name: 1')).toBeInTheDocument()
    expect(await repositories.customers.list(DEV_COMPANY_ID)).toHaveLength(1)
    fireEvent.change(within(sheet).getByLabelText('Address'), { target: { value: '2' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add 1' }))
    expect(await screen.findByText('Customers added: 1')).toBeInTheDocument()
    expect(await screen.findByText('Bisi Foods')).toBeInTheDocument()
    const all = await repositories.customers.list(DEV_COMPANY_ID)
    expect(all).toHaveLength(2)
    expect(all.find(({ name }) => name === 'Bisi Foods')).toMatchObject({ phone: '0805 333 4444', address: 'Ibadan' })
    expect(all.find(({ id }) => id === 'c0')).toMatchObject({ name: 'Okoro and Sons Ltd', labels: ['vip'] })
  })

  it('asks which column is the name, and offers nothing until it knows', async () => {
    open()
    await choose('Nom,Tel\nAda Eze,0807 000 1111\n')
    const sheet = await screen.findByRole('dialog', { name: 'Add from a spreadsheet' })
    expect(within(sheet).getByText('Choose the column with their names.')).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /^Add \d/ })).toBeNull()
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: '0' } })
    expect(within(sheet).getByRole('button', { name: 'Add 1' })).toBeInTheDocument()
  })

  it('says it stopped, and the second time adds only who is missing', async () => {
    const repositories = open()
    const create = repositories.customers.create.bind(repositories.customers)
    const spy = vi.spyOn(repositories.customers, 'create').mockImplementation((row, ctx) => (row.name === 'Three' ? Promise.reject(new Error('no line')) : create(row, ctx)))
    const four = 'Name\nOne\nTwo\nThree\nFour\n'
    await choose(four)
    fireEvent.click(await screen.findByRole('button', { name: 'Add 4' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('It stopped part of the way')
    spy.mockRestore()
    const kept = (await repositories.customers.list(DEV_COMPANY_ID)).length - 1
    expect(kept).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByText('One')).toBeInTheDocument())
    await choose(four)
    fireEvent.click(await screen.findByRole('button', { name: `Add ${4 - kept}` }))
    await screen.findByText(/^Customers added/)
    expect((await repositories.customers.list(DEV_COMPANY_ID)).map(({ name }) => name).sort()).toEqual(['Four', 'Okoro and Sons Ltd', 'One', 'Three', 'Two'])
  })
})
