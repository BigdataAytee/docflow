/**
 * THE ASSISTANT HAS NO WAY TO DELETE OR CANCEL ANYTHING (owner, 1 Jan 2027).
 * Not a tool it is offered, and not a call in the code its tools run.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { TOOLS } from '../../worker/tools'

const FOLDER = 'src/app/assistant'
const files = [...readdirSync(FOLDER).filter((name) => /\.tsx?$/.test(name) && !name.includes('.test.')).map((name) => join(FOLDER, name)), 'src/app/screens/AssistantScreen.tsx']
const ENDS = /\b(?:discardDraft|removeRequest|removeItem|removeExpense|transition|reversePayment|movePayment|archiveCustomer|letGo)\s*\(|\b(?:bin|documents|payments|requests|customers|items|expenses)\s*\.\s*(?:remove|reverse|discardDraft|transition|empty|restore|move)\s*\(/
const UNDO = /\bremoveCustomer\s*\(/

const code = (path: string): string => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replaceAll('localStorage?.removeItem(', '')

describe('The assistant cannot delete or cancel', () => {
  it('is offered no tool that does', () => {
    const names = TOOLS.map(({ name }) => name)
    expect(names.length).toBeGreaterThan(10)
    expect(names.filter((name) => /delete|remove|void|cancel|discard|reverse|empty|restore|bin/.test(name))).toEqual([])
  })

  it('runs nothing that does', () => {
    expect(files.length).toBeGreaterThan(20)
    expect(files.filter((path) => ENDS.test(code(path)))).toEqual([])
  })

  /** A person's own Undo on the card of a contact added a moment ago, and refused once it has papers. */
  it('takes back only a contact it has just added, on a tap', () => {
    expect(files.filter((path) => UNDO.test(code(path)))).toEqual([join(FOLDER, 'contacts.ts')])
  })

  it('knows one when it sees it', () => {
    for (const bad of ['await actions.discardDraft(id)', "repositories.documents.transition(id, 'void', ctx)", 'repositories.bin.empty(companyId, ctx)']) expect(ENDS.test(bad), bad).toBe(true)
  })
})
