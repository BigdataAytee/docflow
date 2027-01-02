/**
 * Whether what is deleted here can be had back. An account whose owner has not
 * run 0045 has no Bin, and nobody is promised one (owner, 2 Jan 2027).
 */
import { createContext, useContext } from 'react'

import { useCompany } from './context'

export const HasBin = createContext(true)

/** What "Delete this?" says will happen: these words, or that it may be gone for good. */
export function useWhy(kept: string): string {
  const { strings } = useCompany()
  return useContext(HasBin) ? kept : strings.bin.noBinWhy
}
