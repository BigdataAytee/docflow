/**
 * Three buttons and More, whatever the document and whatever its state, and
 * nothing offered that cannot be done (Rule #1, §G, §M, §P).
 */

import { describe, expect, it } from 'vitest'

import { type ActionId, type ActionInput, documentActions } from './actions'
import { DOCUMENT_TYPES } from '../../domain/documents/types'

type Over = Partial<ActionInput> & Pick<ActionInput, 'type'>
const of = (over: Over) => documentActions({ status: 'issued', ...over })
const all = (over: Over): ActionId[] => {
  const { main, more } = of(over)
  return [...main, ...more]
}

const FLAGS = [
  'answerable',
  'linkable',
  'revisable',
  'owes',
  'billable',
  'repeatable',
  'reissuable',
  'dispatched',
  'hasPhoto',
  'cancellable',
] as const
const STATUSES = ['draft', 'issued', 'sent', 'accepted', 'rejected', 'dispatched', 'delivered', 'void']

/** Every combination there is, not a hand-picked few. */
function* every(): Generator<ActionInput> {
  for (const type of DOCUMENT_TYPES)
    for (const status of STATUSES)
      for (let bits = 0; bits < 2 ** FLAGS.length; bits += 1) {
        const facts = Object.fromEntries(FLAGS.map((flag, at) => [flag, ((bits >> at) & 1) === 1]))
        yield { type, status, ...facts, ...(bits % 2 === 0 ? {} : { linkedInvoiceId: 'inv_1' }) }
      }
}

describe('Never more than three and More', () => {
  it('holds for every document in every state, and offers nothing twice', () => {
    for (const input of every()) {
      const { main, more } = documentActions(input)
      const said = JSON.stringify(input)
      expect(main.length, said).toBeGreaterThan(0)
      expect(main.length, said).toBeLessThanOrEqual(3)
      expect(new Set([...main, ...more]).size, said).toBe(main.length + more.length)
    }
  })

  it('never puts a correction beside Share (Rule #5)', () => {
    for (const input of every()) {
      for (const id of ['cancel', 'credit', 'void_and_reissue'] as const) {
        expect(documentActions(input).main, JSON.stringify(input)).not.toContain(id)
      }
    }
  })

  /** Every kind, in every state, the unfinished and the cancelled with them (owner, 28 Dec 2026). */
  it('can always download the PDF', () => {
    for (const input of every()) {
      const { main, more } = documentActions(input)
      expect([...main, ...more], JSON.stringify(input)).toContain('download_pdf')
    }
  })

  /** Rule #6: a record is never hostage, whatever became of it. */
  it('can always share one that was issued', () => {
    for (const input of every()) {
      if (input.status !== 'draft') expect(documentActions(input).main).toContain('share_pdf')
    }
  })
})

describe('The first button is what comes next', () => {
  it.each([
    [{ type: 'invoice', owes: true }, 'record_payment'],
    [{ type: 'invoice', owes: false }, 'share_pdf'],
    [{ type: 'quotation', answerable: true, revisable: true }, 'share_pdf'],
    [{ type: 'quotation', status: 'accepted', revisable: true }, 'they_paid'],
    [{ type: 'waybill', dispatched: false }, 'send_out'],
    [{ type: 'waybill', dispatched: true }, 'sign'],
    [{ type: 'waybill', status: 'delivered', dispatched: true }, 'share_pdf'],
    [{ type: 'receipt' }, 'share_pdf'],
    [{ type: 'invoice', status: 'draft' }, 'continue_editing'],
  ] as const)('%o leads with %s', (over, first) => {
    expect(of(over).main[0]).toBe(first)
  })

  it('shows Edit on a quotation that has been sent, not behind More', () => {
    expect(of({ type: 'quotation', status: 'sent', revisable: true, answerable: true }).main).toEqual([
      'share_pdf',
      'edit',
      'record_answer',
    ])
  })
})

describe('Only what can be done', () => {
  it.each(DOCUMENT_TYPES)('a %s draft can be carried on with or deleted', (type) => {
    expect(all({ type, status: 'draft', owes: true, cancellable: true })).toEqual([
      'continue_editing',
      'download_pdf',
      'delete_draft',
    ])
  })

  it('takes no money for a settled or cancelled invoice, and chases nobody', () => {
    for (const over of [{ owes: false }, { owes: true, status: 'void' }]) {
      const offered = all({ type: 'invoice', ...over })
      expect(offered).not.toContain('record_payment')
      expect(offered).not.toContain('chase')
    }
  })

  /** A customer would be signing for nothing (§M), and only once (§P). */
  it('asks for a signature only between leaving and arriving', () => {
    expect(all({ type: 'waybill', dispatched: false })).not.toContain('sign')
    expect(all({ type: 'waybill', dispatched: true })).toContain('sign')
    const arrived = all({ type: 'waybill', status: 'delivered', dispatched: true })
    expect(arrived).not.toContain('sign')
    expect(arrived).not.toContain('add_photo')
  })

  it('turns a receipt into nothing; an invoice’s deliveries are made from its goods line', () => {
    for (const type of DOCUMENT_TYPES) expect(all({ type }).includes('convert')).toBe(type === 'quotation' || type === 'waybill')
  })

  it('opens an invoice only for a receipt that has one', () => {
    expect(all({ type: 'receipt' })).not.toContain('open_invoice')
    expect(all({ type: 'receipt', linkedInvoiceId: 'inv_1' })).toContain('open_invoice')
  })
})

/** Hiding must not become losing: each act is reachable for some document. */
it('leaves every action reachable somewhere', () => {
  const seen = new Set<ActionId>()
  for (const input of every()) {
    const { main, more } = documentActions(input)
    for (const id of [...main, ...more]) seen.add(id)
  }
  expect([...seen].sort()).toEqual(
    [
      'add_photo',
      'bill_balance',
      'cancel',
      'chase',
      'continue_editing',
      'convert',
      'copy_accept_link',
      'credit',
      'delete_draft',
      'download_pdf',
      'edit',
      'open_invoice',
      'record_answer',
      'record_payment',
      'repeat',
      'send_out',
      'share_pdf',
      'sign',
      'they_paid',
      'void_and_reissue',
    ].sort(),
  )
})
