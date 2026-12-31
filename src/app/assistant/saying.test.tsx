/** An answer read as it is written: shown at once, never a claim that is not so, and kept when it is stopped. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Assistant, AssistantAnswer } from '../../data/assistant'
import { createMemoryRepositories } from '../../data/repositories'
import { App } from '../App'
import { DEV_COMPANY_ID, devState } from '../seed'
import { forgetChat } from './chat'
import { connectAssistant } from './connect'

const ask = vi.fn<Assistant['ask']>()
const READY = { on: true, owner: true, spent: 0, limit: 10_000 }
const whole = (text: string, ...calls: { name: string; input: object }[]): AssistantAnswer => ({
  content: [...(text === '' ? [] : [{ type: 'text', text }]), ...calls.map((call, at) => ({ type: 'tool_use', id: `t${at}`, ...call }))],
  more: calls.length > 0,
  spent: 1,
  limit: 10_000,
})

/** One answer, written when the test says so. */
function writing() {
  let tell: (soFar: string) => void = () => undefined
  let done: (answer: AssistantAnswer) => void = () => undefined
  ask.mockImplementationOnce((_messages, _signal, _about, told) => {
    tell = told ?? tell
    return new Promise((resolve) => (done = resolve))
  })
  return { tell: (soFar: string) => act(() => tell(soFar)), done: (answer: AssistantAnswer) => act(async () => done(answer)) }
}
async function say(text: string): Promise<void> {
  const before = ask.mock.calls.length
  fireEvent.change(await screen.findByRole('textbox', { name: 'Ask anything' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(ask.mock.calls.length).toBe(before + 1))
}

beforeEach(() => {
  cleanup()
  localStorage.clear()
  forgetChat()
  ask.mockReset()
  connectAssistant(null)
  connectAssistant({ ask, standing: async () => READY, turn: async () => READY, tell: async () => READY, learn: async () => READY, contact: () => Promise.reject(new Error('no')), log: async () => undefined, latest: async () => [] })
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures', phone: '0809 111 2222' }
  render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath="/assistant" />)
})

describe('an answer still being written', () => {
  it('is on the screen before it is finished, and there once when it is', async () => {
    const answer = writing()
    await say('who owes me money?')
    expect(screen.getByRole('status')).toBeInTheDocument()
    await answer.tell('Okoro owes **₦9')
    // Half a bold word is bold, and not two stars.
    expect(screen.getByText('₦9').tagName).toBe('STRONG')
    expect(document.body.textContent).not.toContain('**')
    await answer.done(whole('Okoro owes **₦9,000**.'))
    expect(screen.getAllByText('₦9,000')).toHaveLength(1)
  })

  it('does not announce a document that is not there', async () => {
    const answer = writing()
    await say('make an invoice for Okoro, 5 bags of cement at 9,000')
    await answer.tell('I have made the invoice for Okoro.')
    expect(screen.queryByText(/I have made the invoice/)).toBeNull()
    ask.mockResolvedValue(whole('Who is it for?'))
    await answer.done(whole('I have made the invoice for Okoro.'))
    await screen.findByText('Who is it for?')
    expect(screen.queryByText(/I have made the invoice/)).toBeNull()
  })

  it('stopped, stays as far as it got, and the next question knows it', async () => {
    const answer = writing()
    await say('who owes me money?')
    await answer.tell('Okoro owes the most')
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByText('Okoro owes the most')).toBeInTheDocument()
    ask.mockResolvedValueOnce(whole('Since May.'))
    await say('since when?')
    expect(JSON.stringify(ask.mock.calls[1]?.[0])).toContain('Okoro owes the most')
  })
})
