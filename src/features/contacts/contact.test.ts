import { describe, expect, it } from 'vitest'

import type { Customer } from '../../data/repositories'
import { firstNumber, internationalDigits } from '../../domain/locale/data/dial-codes'
import { contactWords, fromContactFile, guessed, heldTo } from './contact'
import { patchOf, planFor } from './plan'

describe('a contact file', () => {
  it('is read as phones write it, old and new', () => {
    const old = 'BEGIN:VCARD\nVERSION:2.1\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Ad=C3=A9;Bola;;;\nTEL;CELL:0803 222 1111\nTEL;WORK:0803 222 1111\nTEL;WORK:01 555 0000\nEND:VCARD'
    const newer = 'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Tunde Bello\r\nitem1.EMAIL;TYPE=work:tunde@farm.example\r\nADR;TYPE=WORK:;;12 Creek Road\\, Block B;Apapa;Lagos;;Nig\r\n eria\r\nTEL;VALUE=uri:tel:+2348055550000\r\nEND:VCARD\r\n'
    expect(fromContactFile(`${old}\n${newer}`)).toEqual([
      { name: 'Bola Adé', phone: '0803 222 1111, 01 555 0000' },
      { name: 'Tunde Bello', email: 'tunde@farm.example', address: '12 Creek Road, Block B, Apapa, Lagos, Nigeria', phone: '+2348055550000' },
    ])
  })
})

describe('words that are a contact and nothing else', () => {
  it.each([
    'Bola Ade\n0803 222 1111',
    'Regards,\nBola Ade\nProcurement Manager\nLekki Farms Ltd\n12 Creek Road, Apapa, Lagos\nTel: +234 803 222 1111\nbola@farm.example',
    'save this contact: Bola Ade 08032221111',
  ])('are: %s', (text) => expect(contactWords(text)).not.toBeNull())
  it.each([
    '12 Creek Road, Apapa',
    '0803 222 1111',
    'Bola Ade 08032221111',
    'make an invoice for Bola Ade\n0803 222 1111',
    'Good morning, we need 5 pumps\nBola\n0803 222 1111',
    'How much is it?\n0803 222 1111',
  ])('are not: %s', (text) => expect(contactWords(text)).toBeNull())
  it('may be one line when copied in', () => expect(contactWords('Bola Ade 08032221111', true)).toBe('Bola Ade 08032221111'))

  it('are made out on this device when nobody can be asked, and only by their shape', () => {
    expect(guessed('Bola Ade\nProcurement Manager\nLekki Farms Ltd\n12 Creek Road, Apapa\nTel: +234 803 222 1111\nbola@farm.example')).toEqual({
      name: 'Bola Ade', role: 'Procurement Manager', company: 'Lekki Farms Ltd', address: '12 Creek Road, Apapa', phone: '+234 803 222 1111', email: 'bola@farm.example',
    })
    expect(guessed('Bola Ade 08032221111')).toEqual({ name: 'Bola Ade', phone: '08032221111' })
  })
  it('hold what was read to what they say', () => {
    expect(heldTo({ name: 'Bola Ade', company: 'Ade Group', phone: '08032221111, 0700 000 0000', email: 'x@y.example' }, 'Bola Ade 0803 222 1111')).toEqual({ name: 'Bola Ade', phone: '08032221111' })
  })
})

describe('two numbers for one person', () => {
  it('are called and written to on the first', () => {
    expect(firstNumber('0803 222 1111, 0700 111 2222')).toBe('0803 222 1111')
    expect(internationalDigits('0803 222 1111, 0700 111 2222', 'NG')).toBe('2348032221111')
  })
})

describe('who it is in the book', () => {
  const book: readonly Customer[] = [
    { id: 'a', companyId: 'c', kind: 'company', name: 'Okoro & Sons', phone: '0803 222 1111, 0805 000 0001', address: '1 Old Road', labels: [], privateNote: 'Pays late' },
    { id: 'b', companyId: 'c', kind: 'person', name: 'Bola Ade', phone: '0803 222 1111', email: 'Bola@Farm.example', labels: [] },
  ]
  it('is by any of their numbers, and among several the one of the same name', () => {
    expect(planFor({ name: 'Somebody', phone: '+2348050000001' }, book)).toMatchObject({ kind: 'same', on: 'phone', customer: { id: 'a' } })
    expect(planFor({ name: 'bola  ade', phone: '08032221111' }, book)).toMatchObject({ kind: 'same', on: 'phone', customer: { id: 'b' }, changes: [] })
  })
  it('is by the email, whatever its capitals, and a new number goes beside the old', () => {
    const plan = planFor({ name: 'Bola Ade', phone: '0700 111 2222', email: 'bola@farm.example' }, book)
    expect(plan).toMatchObject({ kind: 'same', on: 'email', customer: { id: 'b' }, changes: [{ field: 'phone', now: '0803 222 1111, 0700 111 2222', was: '0803 222 1111' }] })
  })
  it('writes over nothing for somebody of the same name, and keeps the rest on their note', () => {
    const plan = planFor({ company: 'Okoro & Sons', name: 'Tunde', phone: '0909 999 9999', email: 'tunde@okoro.example', address: '9 New Road' }, book)
    if (plan.kind !== 'same') throw new Error('made twice')
    expect(patchOf(plan.changes)).toEqual({ email: 'tunde@okoro.example', privateNote: 'Pays late\nTunde, 0909 999 9999, tunde@okoro.example' })
    expect(patchOf(plan.changes, true)).toEqual({ email: undefined, privateNote: 'Pays late' })
  })
  it('is new when nothing matches, and says who has nearly the same name', () => {
    expect(planFor({ company: 'Okoro & Sons Ltd', phone: '0700 111 2222' }, book)).toMatchObject({ kind: 'new', like: 'Okoro & Sons', customer: { name: 'Okoro & Sons Ltd' } })
    expect(planFor({ phone: '0700 111 2222' }, book)).toMatchObject({ kind: 'new', customer: { name: '0700 111 2222' } })
  })
})
