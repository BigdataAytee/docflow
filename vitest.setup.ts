import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// Screens arrive behind the first one, and here the first arrival is compiled
// on the way. Longer to wait changes nothing for a test that passes.
configure({ asyncUtilTimeout: 5_000 })

afterEach(cleanup)
// One tab per test: what a tab remembers does not reach the next one.
afterEach(() => globalThis.sessionStorage?.clear())
