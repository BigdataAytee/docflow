/**
 * The words in an old Excel file: `.xls`, from before the zip kind.
 *
 * A small disk in a file (OLE), with the workbook as one stream on it, and the
 * stream a run of records (BIFF). As in `office.ts` this takes the text out so
 * it can be searched, and keeps the file for anything more: a date is the
 * number Excel keeps it as, since only the cell's format says otherwise.
 */

import { type Cell, rowText } from './sheet'

const MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
/** Above this a sector number means "no more", not a place. */
const LAST = 0xfffffffa

export const isOldOffice = (bytes: Uint8Array): boolean => MAGIC.every((byte, at) => bytes[at] === byte)

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

/** The workbook's own stream, or null when the file is some other old kind. */
function workbook(bytes: Uint8Array): Uint8Array | null {
  const head = viewOf(bytes)
  const sector = 1 << head.getUint16(0x1e, true)
  const small = 1 << head.getUint16(0x20, true)
  const at = (id: number): number => (id + 1) * sector

  const follow = (first: number, next: (id: number) => number, read: (id: number) => Uint8Array): Uint8Array => {
    const parts: Uint8Array[] = []
    let total = 0
    for (let id = first; id < LAST; id = next(id)) {
      const part = read(id)
      total += part.length
      // A chain that bites its own tail would be followed for ever.
      if (part.length === 0 || total > bytes.length) throw new Error('not a whole file')
      parts.push(part)
    }
    const all = new Uint8Array(total)
    let to = 0
    for (const part of parts) {
      all.set(part, to)
      to += part.length
    }
    return all
  }

  const table: number[] = []
  for (let slot = 0x4c; slot < 0x200; slot += 4) table.push(head.getUint32(slot, true))
  for (let more = head.getUint32(0x44, true); more < LAST && table.length < bytes.length / sector; ) {
    for (let slot = 0; slot < sector - 4; slot += 4) table.push(head.getUint32(at(more) + slot, true))
    more = head.getUint32(at(more) + sector - 4, true)
  }
  const each = sector / 4
  const nextSector = (id: number): number => {
    const holds = table[Math.floor(id / each)]
    return holds === undefined || holds >= LAST ? LAST : head.getUint32(at(holds) + (id % each) * 4, true)
  }
  const stream = (first: number): Uint8Array => follow(first, nextSector, (id) => bytes.subarray(at(id), at(id) + sector))

  const directory = stream(head.getUint32(0x30, true))
  const entries = viewOf(directory)
  let root: { first: number } | undefined
  let book: { first: number; size: number } | undefined
  for (let entry = 0; entry + 128 <= directory.length; entry += 128) {
    const letters = Math.max(0, entries.getUint16(entry + 64, true) / 2 - 1)
    const name = String.fromCharCode(...Array.from({ length: Math.min(letters, 31) }, (_, n) => entries.getUint16(entry + n * 2, true)))
    const found = { first: entries.getUint32(entry + 116, true), size: entries.getUint32(entry + 120, true) }
    if (directory[entry + 66] === 5) root = found
    else if (name === 'Workbook' || name === 'Book') book = found
  }
  if (book === undefined) return null
  if (book.size >= head.getUint32(0x38, true)) return stream(book.first).subarray(0, book.size)
  if (root === undefined) return null
  const minis = stream(root.first)
  const chain = viewOf(stream(head.getUint32(0x3c, true)))
  return follow(
    book.first,
    (id) => chain.getUint32(id * 4, true),
    (id) => minis.subarray(id * small, (id + 1) * small),
  ).subarray(0, book.size)
}

/** Reads across the joins: a long table of words is cut into records anywhere. */
class Pieces {
  private piece = 0
  private at = 0
  constructor(private readonly pieces: readonly Uint8Array[]) {}
  get left(): boolean {
    this.turn()
    return this.piece < this.pieces.length
  }
  private turn(): boolean {
    let turned = false
    while (this.piece < this.pieces.length && this.at >= (this.pieces[this.piece]?.length ?? 0)) {
      this.piece += 1
      this.at = 0
      turned = true
    }
    return turned
  }
  byte(): number {
    this.turn()
    const value = this.pieces[this.piece]?.[this.at]
    if (value === undefined) throw new Error('not a whole file')
    this.at += 1
    return value
  }
  number(size: 2 | 4): number {
    let value = 0
    for (let n = 0; n < size; n += 1) value += this.byte() * 256 ** n
    return value
  }
  /** Letters, one byte or two each. Cut in the middle, the next piece says which again. */
  text(length: number): string {
    const flags = this.byte()
    let wide = (flags & 1) === 1
    const runs = (flags & 8) === 0 ? 0 : this.number(2)
    const extra = (flags & 4) === 0 ? 0 : this.number(4)
    let text = ''
    for (let n = 0; n < length; n += 1) {
      if (this.turn()) wide = (this.byte() & 1) === 1
      text += String.fromCharCode(wide ? this.number(2) : this.byte())
    }
    for (let n = runs * 4 + extra; n > 0; n -= 1) this.byte()
    return text
  }
}

/** Excel's short way of writing a number. */
function short(raw: number): number {
  const whole = (raw & 2) !== 0
  const wide = new DataView(new ArrayBuffer(8))
  wide.setUint32(4, raw & ~3, true)
  const value = whole ? raw >> 2 : wide.getFloat64(0, true)
  return (raw & 1) !== 0 ? value / 100 : value
}

/** Null when it is not a workbook, or wants a password. */
export function xlsText(bytes: Uint8Array): string | null {
  const book = workbook(bytes)
  if (book === null) return null
  const view = viewOf(book)
  const records: { type: number; data: Uint8Array; also: Uint8Array[] }[] = []
  for (let at = 0; at + 4 <= book.length; ) {
    const type = view.getUint16(at, true)
    const data = book.subarray(at + 4, at + 4 + view.getUint16(at + 2, true))
    if (type === 0x3c) records.at(-1)?.also.push(data)
    else records.push({ type, data, also: [] })
    at += 4 + data.length
    if (data.length === 0 && type === 0) break
  }
  // 5 is the one before Unicode: its letters are one byte each, with no flag.
  const old = records[0] !== undefined && viewOf(records[0].data).getUint16(0, true) === 0x0500
  const letters = (data: Uint8Array, from: number): string => {
    const length = viewOf(data).getUint16(from, true)
    return old
      ? new TextDecoder('windows-1252').decode(data.subarray(from + 2, from + 2 + length))
      : new Pieces([data.subarray(from + 2)]).text(length)
  }

  const words: string[] = []
  const lines: string[] = []
  let row = -1
  let cells: Cell[] = []
  const turn = (to: number): void => {
    if (to === row) return
    const text = rowText(cells)
    if (text !== '') lines.push(text)
    cells = []
    row = to
  }
  let column = 0
  const put = (data: Uint8Array, said: string | number | undefined, along = 0): void => {
    turn(viewOf(data).getUint16(0, true))
    column = viewOf(data).getUint16(2, true) + along
    if (said !== undefined) cells.push({ column, said })
  }

  for (const { type, data, also } of records) {
    const has = viewOf(data)
    if (type === 0x2f) return null
    else if (type === 0x0809) turn(-1)
    else if (type === 0xfc) {
      const pieces = new Pieces([data.subarray(8), ...also])
      for (let left = has.getUint32(4, true); left > 0 && pieces.left; left -= 1) words.push(pieces.text(pieces.number(2)))
    } else if (type === 0xfd) put(data, words[has.getUint32(6, true)])
    else if (type === 0x0204) put(data, letters(data, 6))
    else if (type === 0x0203) put(data, has.getFloat64(6, true))
    else if (type === 0x027e) put(data, short(has.getInt32(6, true)))
    else if (type === 0xbd) {
      for (let at = 4; at + 6 < data.length; at += 6) put(data, short(has.getInt32(at + 2, true)), (at - 4) / 6)
    } else if (type === 0x06) put(data, has.getUint16(12, true) === 0xffff ? undefined : has.getFloat64(6, true))
    // What a formula came to, when it came to words.
    else if (type === 0x0207) cells.push({ column, said: letters(data, 0) })
  }
  turn(-1)
  return lines.join('\n')
}
