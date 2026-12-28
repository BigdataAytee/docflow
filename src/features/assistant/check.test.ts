import { describe, expect, it } from 'vitest'

import { TOOLS } from '../../../worker/tools'
import { tidied, wrongWith } from './check'

const schema = TOOLS.find(({ name }) => name === 'create_document')?.input_schema ?? { type: 'object' as const }

describe('what the model sent, written the way the tool takes it', () => {
  it('is taken as it was meant', () => {
    const tidy = tidied({ type: 'Invoice', customer: 'Okoro', request_id: null, lines: '[{"name":"Cement","qty":"1,200","price":9000.5}]' }, schema)
    expect(tidy).toEqual({ type: 'invoice', new_customer: { name: 'Okoro' }, lines: [{ description: 'Cement', quantity: 1200, unit_price: '9000.5' }] })
    expect(wrongWith(tidy, schema)).toBeNull()
  })
  it('is never guessed at: what is not clear goes back', () => {
    for (const quantity of ['about 5', '1,5', '5 bags']) expect(wrongWith(tidied({ type: 'invoice', lines: [{ description: 'x', quantity }] }, schema), schema)).toMatch(/quantity must be a number/)
    expect(wrongWith(tidied({ type: 'invoice', lines: [{ description: 'x', paid: true }] }, schema), schema)).toMatch(/not something this takes/)
    expect(wrongWith(tidied({ type: 'invoice' }, schema), schema)).toMatch(/lines is missing/)
  })
  it('keeps an empty text, which takes a thing off', () => {
    const change = TOOLS.find(({ name }) => name === 'change_document')?.input_schema ?? schema
    expect(tidied({ document_id: 'a', change_lines: [{ line: 1, unit: '' }] }, change)).toEqual({ document_id: 'a', change_lines: [{ line: 1, unit: '' }] })
  })
})
