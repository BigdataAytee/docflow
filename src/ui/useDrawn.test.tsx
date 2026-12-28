/** A long list that stopped for good, part way down, on a phone that was busy. */
import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useDrawn } from './useDrawn'

afterEach(() => vi.unstubAllGlobals())

it('goes on when the end came into view while an older note was still waiting', () => {
  let tell: (entries: { isIntersecting: boolean }[]) => void = () => undefined
  vi.stubGlobal('IntersectionObserver', class {
    constructor(told: typeof tell) { tell = told }
    observe() {}
    disconnect() {}
  })
  function List() {
    const { count, end } = useDrawn(300, 'test')
    return <div ref={end}>{count}</div>
  }
  render(<List />)
  expect(screen.getByText('24')).toBeInTheDocument()
  act(() => tell([{ isIntersecting: false }, { isIntersecting: true }]))
  expect(screen.getByText('36')).toBeInTheDocument()
  // Gone past again: nothing more is wanted yet.
  act(() => tell([{ isIntersecting: true }, { isIntersecting: false }]))
  expect(screen.getByText('36')).toBeInTheDocument()
})
