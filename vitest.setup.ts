import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(cleanup)
// One tab per test: what a tab remembers does not reach the next one.
afterEach(() => globalThis.sessionStorage?.clear())
