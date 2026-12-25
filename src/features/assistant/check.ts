/** Whether what the model sent is what the tool takes. Said in words, so it can put it right. */
import type { Schema } from '../../../supabase/functions/assistant/tools'

export function wrongWith(value: unknown, schema: Schema, at = 'input'): string | null {
  switch (schema.type) {
    case 'string':
      if (typeof value !== 'string') return `${at} must be text`
      if (schema.enum !== undefined && !schema.enum.includes(value)) return `${at} must be one of: ${schema.enum.join(', ')}`
      return null
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? null : `${at} must be a number`
    case 'integer':
      return Number.isInteger(value) ? null : `${at} must be a whole number`
    case 'boolean':
      return typeof value === 'boolean' ? null : `${at} must be true or false`
    case 'array':
      if (!Array.isArray(value)) return `${at} must be a list`
      return first(value.map((each, index) => (schema.items === undefined ? null : wrongWith(each, schema.items, `${at}[${index}]`))))
    case 'object': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return `${at} must be an object`
      const given = value as Record<string, unknown>
      const known = schema.properties ?? {}
      return first([
        ...(schema.required ?? []).map((name) => (given[name] === undefined ? `${at}.${name} is missing` : null)),
        ...Object.entries(given).map(([name, each]) => {
          const wanted = Object.hasOwn(known, name) ? known[name] : undefined
          return wanted === undefined ? `${at}.${name} is not something this takes` : wrongWith(each, wanted, `${at}.${name}`)
        }),
      ])
    }
  }
}

const first = (found: readonly (string | null)[]): string | null => found.find((wrong) => wrong !== null) ?? null
