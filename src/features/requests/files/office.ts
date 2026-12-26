/**
 * The words in a Word, Excel or PowerPoint file.
 *
 * Each is a zip of XML, and a browser can already unzip. Not a reader of the
 * format: it takes the text out so an enquiry can be searched, and the file
 * itself is kept for anything more.
 */

import { type Cell, rowText } from './sheet'

const END = 0x06054b50
const ENTRY = 0x02014b50

/** What holds the words, in the order somebody would read them. */
const PARTS = /^(word\/(document|header\d*|footer\d*)|xl\/(sharedStrings|worksheets\/sheet\d+)|ppt\/slides\/slide\d+)\.xml$/

/** Unpacked, no more than this: a small zip can hold a very large nothing. */
const MOST = 40_000_000

async function inflate(packed: Uint8Array): Promise<string> {
  const stream = new Blob([new Uint8Array(packed)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    text += decoder.decode(value, { stream: true })
    if (text.length > MOST) throw new Error('too large to unpack')
  }
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** XML or HTML with the tags gone, a line for each paragraph, row or cell. */
export function wordsIn(markup: string): string {
  return markup
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(w:tab|a:tab)\b[^>]*>/g, ' ')
    .replace(/<\/(w:p|a:p|si|row|p|div|tr|li|h\d|title)>|<(w:br|br)\b[^>]*>/gi, '\n')
    .replace(/<\/(td|th|w:tc|c)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
      const code = decimal !== undefined ? Number(decimal) : hex !== undefined ? parseInt(hex, 16) : undefined
      if (code !== undefined) return code <= 0x10ffff ? String.fromCodePoint(code) : ' '
      return ENTITIES[(name ?? '').toLowerCase()] ?? whole
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** `C12` is the third column: 2. */
const columnOf = (at: string): number => [...at].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1

/** A sheet, row by row. Its words are in a list of their own, and its cells point at them. */
function rowsIn(sheet: string, words: readonly string[]): string {
  const rows: string[] = []
  for (const [, row = ''] of sheet.matchAll(/<row\b(?:[^>]*[^/>])?>([\s\S]*?)<\/row>/g)) {
    const cells: Cell[] = []
    for (const [, about = '', inside = ''] of row.matchAll(/<c\b((?:[^>"]|"[^"]*")*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = /\bt="(\w+)"/.exec(about)?.[1]
      const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inside)?.[1] ?? ''
      const said =
        type === 's' ? (words[Number(value)] ?? '') : type === 'inlineStr' ? wordsIn(inside) : type === undefined || type === 'n' ? (value === '' ? '' : Number(value)) : wordsIn(value)
      const at = /\br="([A-Z]+)\d+"/.exec(about)?.[1]
      cells.push({ column: at === undefined ? (cells.at(-1)?.column ?? -1) + 1 : columnOf(at), said })
    }
    const text = rowText(cells)
    if (text !== '') rows.push(text)
  }
  return rows.join('\n')
}

/** Null when this is not one of those files. */
export async function officeText(bytes: Uint8Array): Promise<string | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== END) end -= 1
  if (end < 0) return null

  const found: { name: string; xml: string }[] = []
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== ENTRY) break
    const [name, extra, comment] = [28, 30, 32].map((offset) => view.getUint16(at + offset, true)) as [number, number, number]
    const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name))
    if (PARTS.test(path)) {
      const local = view.getUint32(at + 42, true)
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const packed = bytes.subarray(from, from + view.getUint32(at + 20, true))
      const xml = view.getUint16(at + 10, true) === 0 ? new TextDecoder().decode(packed) : await inflate(packed)
      found.push({ name: path, xml })
    }
    at += 46 + name + extra + comment
  }
  if (found.length === 0) return null
  const shared = found.find(({ name }) => name === 'xl/sharedStrings.xml')?.xml ?? ''
  const words = [...shared.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(([, inside = '']) => wordsIn(inside.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')))
  return found
    .filter(({ name }) => name !== 'xl/sharedStrings.xml')
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
    .map(({ name, xml }) => (name.startsWith('xl/') ? rowsIn(xml, words) : wordsIn(xml)))
    .filter((text) => text !== '')
    .join('\n')
}
