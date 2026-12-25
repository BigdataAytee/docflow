/**
 * The assistant's tools, run here over the records already in this browser.
 *
 * What the model sends is checked against the tool, and against what was
 * really said (`said.ts`). Anything wrong is told to it, so it can put it right.
 */
import { TOOLS } from '../../../supabase/functions/assistant/tools'
import { wrongWith } from '../../features/assistant/check'
import { type Bench, lookingAt } from './bench'
import { makingTools } from './making'
import { readingTools } from './reading'

export interface Ran {
  readonly text: string
  readonly failed?: true
}

export function benchTools(bench: Bench): (name: string, input: unknown) => Ran {
  const looking = lookingAt(bench)
  const all = { ...readingTools(bench, looking), ...makingTools(bench, looking) }
  return (name, input) => {
    const tool = TOOLS.find((each) => each.name === name)
    const run = Object.hasOwn(all, name) ? all[name] : undefined
    if (tool === undefined || run === undefined) return { text: `There is no tool called ${name}.`, failed: true }
    const wrong = wrongWith(input, tool.input_schema)
    if (wrong !== null) return { text: wrong, failed: true }
    try {
      return { text: JSON.stringify(run(input as never)) }
    } catch (cause) {
      return { text: cause instanceof Error ? cause.message : String(cause), failed: true }
    }
  }
}
