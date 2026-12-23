import { describe, expect, it } from 'vitest'

import { writePdf } from './pdf'

const page = (texts: { text: string }[]) => ({
  jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  pixelWidth: 10,
  pixelHeight: 14,
  texts: texts.map((run) => ({ left: 0.1, top: 0.1, width: 0.3, height: 0.02, ...run })),
})
const read = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

describe('writePdf', () => {
  it('points at every object it wrote, exactly', () => {
    const file = read(writePdf('INV-1', [page([{ text: 'one' }]), page([])]))
    const table = [...file.matchAll(/^(\d{10}) 00000 n/gm)].map((row) => Number(row[1]))
    expect(table).toHaveLength(10)
    table.forEach((offset, index) => expect(file.slice(offset)).toMatch(new RegExp(`^${index + 1} 0 obj`)))
    expect(file.slice(Number(/startxref\n(\d+)/.exec(file)?.[1]))).toMatch(/^xref/)
    expect(file).toContain('/Count 2')
  })

  it('carries the naira sign, and makes an address one to tap', () => {
    const file = read(writePdf('x', [page([{ text: '₦5' }, { text: 'Pay https://pay.example/(a)' }])]))
    expect(file).toContain('<FEFF20A60035>')
    expect(file).toContain('/URI(https://pay.example/)')
  })
})
