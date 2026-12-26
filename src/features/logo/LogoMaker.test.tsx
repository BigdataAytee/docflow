import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories, emptyState } from '../../data/repositories'
import type { Idea } from './engine'
import { LogoMaker } from './LogoMaker'

const paint = vi.fn(async (idea: Idea) => `data:image/png;base64,${btoa(idea.id)}`)
const onUse = vi.fn(async (_url: string) => undefined)
const onClose = vi.fn()
const open = () =>
  render(
    <CompanyProvider companyId="co" repositories={createMemoryRepositories(emptyState())} profile={{ locale: 'EN-NG' }}>
      <LogoMaker businessName="Adeyemi Works" ink="navy" paint={paint} onUse={onUse} onClose={onClose} onPaper={(url) => <img alt="paper" src={url} />} />
    </CompanyProvider>,
  )
const ideas = () => screen.queryAllByRole('button', { name: /^Idea \d+$/ })

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('making a logo', () => {
  it('asks two things, shows four, keeps them when more are asked for, and draws none twice', async () => {
    open()
    expect(screen.getByRole('button', { name: 'Show me ideas' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('What the business does'), { target: { value: 'We repair generators' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show me ideas' }))
    await waitFor(() => expect(ideas().every((idea) => !idea.hasAttribute('disabled'))).toBe(true))
    expect(ideas()).toHaveLength(4)
    const first = ideas()[0]!.querySelector('img')!.src
    fireEvent.click(screen.getByRole('button', { name: 'More ideas' }))
    await waitFor(() => expect(paint).toHaveBeenCalledTimes(8))
    expect(ideas()).toHaveLength(8)
    expect(ideas()[0]!.querySelector('img')!.src).toBe(first)
  })

  it('has them all again after the app was closed', async () => {
    const { unmount } = open()
    fireEvent.change(screen.getByLabelText('What the business does'), { target: { value: 'We repair generators' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show me ideas' }))
    fireEvent.click(await screen.findByRole('button', { name: 'More ideas' }))
    unmount()
    open()
    expect(ideas()).toHaveLength(8)
    expect(screen.getByLabelText('What the business does')).toHaveValue('We repair generators')
  })

  it('shows the chosen one on paper, uses that very picture, and stays open when it could not be kept', async () => {
    open()
    fireEvent.change(screen.getByLabelText('What the business does'), { target: { value: 'We repair generators' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show me ideas' }))
    const second = await screen.findByRole('button', { name: 'Idea 2' })
    await waitFor(() => expect(second).toBeEnabled())
    const picture = second.querySelector('img')!.src
    fireEvent.click(second)
    expect(screen.getByAltText('paper')).toHaveAttribute('src', picture)
    onUse.mockRejectedValueOnce(new Error('full'))
    fireEvent.click(screen.getByRole('button', { name: 'Use this logo' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Use this logo' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onUse).toHaveBeenLastCalledWith(picture)
  })

  it('says when they have run out, and offers no more', async () => {
    localStorage.setItem('docflow.logo', JSON.stringify({ name: 'Adeyemi Works', description: 'A farm', count: 10_000 }))
    open()
    expect(await screen.findByText(/Those are all the ideas/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More ideas' })).toBeNull()
  })
})
