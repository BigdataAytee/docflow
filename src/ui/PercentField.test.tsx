import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'

import { PercentField } from './PercentField'

afterEach(cleanup)
let set: (value: number) => void = () => undefined
let held = 0
function Page() {
  const [value, setValue] = useState(0)
  set = setValue
  held = value
  return <PercentField value={value} onValue={setValue} label="VAT" className="" />
}
it('takes 7.5 a key at a time, keeps nothing that is no rate, and shows one put in by something else', () => {
  render(<Page />)
  const box = screen.getByRole('textbox', { name: 'VAT' })
  const typed = (value: string): string => (fireEvent.change(box, { target: { value } }), (box as HTMLInputElement).value)
  expect(['7', '7.', '7.5'].map(typed)).toEqual(['7', '7.', '7.5'])
  expect(held).toBe(7.5)
  expect(typed('')).toBe('')
  expect(held).toBe(0)
  expect(typed('250')).toBe('250')
  expect(held).toBe(0)
  fireEvent.change(box, { target: { value: '2' } })
  expect(held).toBe(2)
  act(() => set(10))
  expect(box).toHaveProperty('value', '10')
})
