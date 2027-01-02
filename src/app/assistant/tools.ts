/**
 * The assistant's tools, run here over the records already in this browser.
 *
 * What the model sends is checked against the tool, and against what was
 * really said (`said.ts`). Anything wrong is told to it, so it can put it right.
 */
import { TOOLS } from '../../../worker/tools'
import { tidied, wrongWith } from '../../features/assistant/check'
import type { Part } from '../store'
import { lacking } from '../Unavailable'
import { type Bench, lookingAt } from './bench'
import { changingTools } from './changing'
import { countingTools } from './counting'
import { draftingAt } from './drafting'
import { makingTools } from './making'
import { readingTools } from './reading'
import { searchingTools } from './searching'

export interface Ran {
  readonly text: string
  readonly failed?: true
  /** What it came to, when that takes a moment. */
  readonly later?: Promise<string>
}

/** What each has to have read. One that answered without it would be making it up. */
const WRITING: readonly Part[] = ['company', 'customers', 'documents']
const NEEDS: Readonly<Record<string, readonly Part[]>> = {
  get_money: ['documents', 'payments', 'creditNotes', 'customers'],
  get_customer: ['documents', 'payments', 'creditNotes', 'customers'],
  get_deliveries: ['documents', 'customers'],
  // What it is a report of is asked for below: one list missing costs the reports that stand on it.
  get_report: ['company', 'customers'],
  get_jobs: ['requests', 'documents', 'customers'],
  read_document: ['documents'],
  read_request: ['requests'],
  list_saved_items: ['items'],
  find_past_prices: ['company', 'documents', 'items'],
  create_request: ['requests'],
  link_to_request: [...WRITING, 'requests'],
  search_prices: ['company'],
  make_pdf: [...WRITING, 'assets', 'payments', 'creditNotes'],
}
const REPORTS: Readonly<Record<string, readonly Part[]>> = {
  requests: ['requests', 'documents'],
  purchase_orders: ['requests', 'documents'],
  invoices: ['documents', 'payments', 'creditNotes'],
  payments: ['payments'],
  expenses: ['expenses'],
}

export function benchTools(bench: Bench): (name: string, input: unknown) => Ran {
  const looking = lookingAt(bench)
  const drafting = draftingAt(bench, looking)
  const all = { ...readingTools(bench, looking), ...countingTools(bench, looking), ...makingTools(bench, looking, drafting), ...changingTools(bench, looking, drafting), ...searchingTools(bench, looking) }
  return (name, sent) => {
    const tool = TOOLS.find((each) => each.name === name)
    const run = Object.hasOwn(all, name) ? all[name] : undefined
    if (tool === undefined || run === undefined) return { text: `There is no tool called ${name}.`, failed: true }
    const input = tidied(sent, tool.input_schema)
    const wrong = wrongWith(input, tool.input_schema)
    if (wrong !== null) return { text: wrong, failed: true }
    const { missing } = bench.now()
    const needed = lacking({ missing }, [...(NEEDS[name] ?? (name === 'search_records' || name === 'show_screen' ? [] : WRITING)), ...(name === 'get_report' ? (REPORTS[String((input as { of?: unknown }).of)] ?? ['documents' as const]) : [])])
    if (needed.length > 0) return { text: `Could not be loaded just now: ${needed.join(', ')}. This cannot be done or answered until they are. Say so, and do not guess.`, failed: true }
    try {
      const done = run(input as never)
      if (done instanceof Promise) return { text: '', later: done.then(String) }
      const text = JSON.stringify(done)
      return { text: missing.length === 0 ? text : `${text}\nNot everything could be loaded (${missing.join(', ')}), so this may be incomplete. Say so.` }
    } catch (cause) {
      return { text: cause instanceof Error ? cause.message : String(cause), failed: true }
    }
  }
}
