/** Whether what the model sent is what the tool takes. Said in words, so it can put it right. */
import type { Schema } from '../../../worker/tools'

/** What it calls things now and then, and what they are called here. */
const ALSO: Readonly<Record<string, string>> = {
  price: 'unit_price', rate: 'unit_price', qty: 'quantity', name: 'description', item: 'description', items: 'lines', document_type: 'type',
  customer: 'new_customer', customer_name: 'new_customer', address: 'customer_address',
}
const opened = (value: unknown): unknown => {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

/**
 * The same thing, written the way the tool takes it: 9000 for "9000", a blank
 * for something left out. Sending it back to be written again is another long
 * wait for somebody, over nothing. What it MEANS is never touched here.
 */
export function tidied(value: unknown, schema: Schema): unknown {
  switch (schema.type) {
    case 'string': {
      if (typeof value === 'number') return String(value)
      return typeof value === 'string' && schema.enum !== undefined ? (schema.enum.find((each) => each === value.trim().toLowerCase()) ?? value) : value
    }
    case 'number':
    case 'integer':
      return typeof value === 'string' && /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(value.trim()) ? Number(value.replace(/,/g, '')) : value
    case 'boolean':
      return value === 'true' ? true : value === 'false' ? false : value
    case 'array': {
      const { items } = schema
      const list = opened(value)
      const all = Array.isArray(list) ? list : list !== null && typeof list === 'object' ? [list] : null
      return all === null || items === undefined ? list : all.map((each) => tidied(each, items))
    }
    case 'object': {
      const given = opened(value)
      const known = schema.properties ?? {}
      if (typeof given === 'string' && schema.required?.join() === 'name') return { name: given }
      if (given === null || typeof given !== 'object' || Array.isArray(given)) return given
      const held: Record<string, unknown> = {}
      for (const [name, each] of Object.entries(given)) {
        const also = Object.hasOwn(ALSO, name) ? (ALSO[name] ?? name) : name
        const called = !Object.hasOwn(known, name) && Object.hasOwn(known, also) && !Object.hasOwn(given, also) ? also : name
        const wanted = Object.hasOwn(known, called) ? known[called] : undefined
        // Nothing, for something that need not be there. An empty text can be meant: it takes a thing off.
        const isBlank = each === null || (each === '' && wanted !== undefined && (wanted.type !== 'string' || wanted.enum !== undefined))
        if (isBlank && schema.required?.includes(called) !== true) continue
        held[called] = wanted === undefined ? each : tidied(each, wanted)
      }
      return held
    }
  }
}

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
