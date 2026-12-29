import { describe, expect, it } from 'vitest'

import { outLoud } from '../../../worker/live'
import { heard } from '../../../worker/model'
import { unwritten } from '../../../worker/written'

const hear = (content: string, tool_calls: object[] = []) => heard({ choices: [{ finish_reason: 'stop', message: { content, tool_calls } }] } as never, () => 'x')

describe('a tool written out instead of called', () => {
  it('is done, and nobody reads it', () => {
    expect(hear("The price on it is **NGN 3**.\n\nshow_screen(screen='request', id='abc12-9')")).toEqual({
      content: [{ type: 'text', text: 'The price on it is **NGN 3**.' }, { type: 'tool_use', id: 'x', name: 'show_screen', input: { screen: 'request', id: 'abc12-9' } }],
      more: true,
    })
  })
  it.each([
    ['```tool_code\nprint(make_pdf(document_id="a, (b)"))\n```', 'make_pdf', { document_id: 'a, (b)' }],
    ['search_prices({"parts": [{"part_number": "A-1", "description": "it\'s"}]})', 'search_prices', { parts: [{ part_number: 'A-1', description: "it's" }] }],
    ["create_document(type='invoice', lines=[{'description': 'Hose', 'quantity': 2}], full_wording=True)", 'create_document', { type: 'invoice', lines: [{ description: 'Hose', quantity: 2 }], full_wording: true }],
    ['<|tool_call>call:get_jobs{}<tool_call|>', 'get_jobs', {}],
  ])('however it is written: %s', (said, name, input) => expect(unwritten(said)).toEqual({ text: '', calls: [{ name, input }] }))
  it('is never half done, never done twice, and leaves ordinary words alone', () => {
    expect(unwritten("Here. show_screen(screen='req")).toEqual({ text: 'Here.', calls: [] })
    expect(hear("Ok. get_jobs()", [{ id: 'a', function: { name: 'get_jobs', arguments: '{}' } }])?.content.filter(({ type }) => type === 'tool_use')).toHaveLength(1)
    expect(unwritten('Show the screen (again), 2 (two) of them.').calls).toEqual([])
  })
  it('is not seen while it is being written either', () => {
    expect(outLoud("Done. show_screen(screen='re")).toBe('Done. '.trimEnd() + ' ')
  })
})
