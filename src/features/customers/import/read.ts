/** A list of customers in whatever it was saved as: CSV, Excel old or new. */
import { guessMapping, isMappable, parseCsv, type ParsedCsv } from './csv'

/** A title and a blank line are often above the headings. */
const LOOK = 10

/** Excel on a computer set to French or German puts `;` between, and a copy puts tabs. */
function delimiterOf(text: string): string {
  const first = text.split(/\r?\n/).slice(0, LOOK).join('\n')
  const [best] = [',', ';', '\t'].map((mark) => ({ mark, count: first.split(mark).length })).sort((a, b) => b.count - a.count)
  return best?.mark ?? ','
}

function textOf(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // What Excel on Windows calls "CSV" without saying UTF-8.
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Where the headings are. A list with none is all customers, and its columns are numbered. */
export function headed(all: readonly (readonly string[])[], numbered: (column: number) => string): ParsedCsv | null {
  const rows = all.filter((row) => row.some((cell) => cell.trim() !== ''))
  const [first] = rows
  if (first === undefined) return null
  // "Customer list 2026" over the top looks like a heading too, so the one that names most.
  const named = rows.slice(0, LOOK).map(guessMapping).map((guess) => (isMappable(guess) ? Object.values(guess).filter((column) => column !== null).length : 0))
  const most = Math.max(...named)
  const at = most === 0 ? -1 : named.indexOf(most)
  // A number or an address in it is somebody, not a heading.
  const headings = at >= 0 ? at : first.some((cell) => /[\d@]/.test(cell)) ? -1 : 0
  const body = rows.slice(headings + 1)
  if (body.length === 0) return null
  const wide = Math.max(...rows.map((row) => row.length))
  const names = headings < 0 ? [] : (rows[headings] ?? [])
  return { headers: Array.from({ length: wide }, (_, column) => names[column]?.trim() || numbered(column + 1)), rows: body }
}

/** Null when there is no list in it. */
export async function readList(file: Blob, numbered: (column: number) => string): Promise<ParsedCsv | null> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // Office's own readers, already here for enquiries, fetched when one is chosen.
  const [{ officeText }, { isOldOffice, xlsText }, { cellsOf }] = await Promise.all([
    import('../../requests/files/office'),
    import('../../requests/files/xls'),
    import('../../requests/files/sheet'),
  ])
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (zipped || isOldOffice(bytes)) {
    const text = zipped ? await officeText(bytes) : xlsText(bytes)
    return text === null ? null : headed(text.split('\n').map((line) => cellsOf(line) ?? [line]), numbered)
  }
  // A picture or a PDF is not a list, whatever it is called.
  if (bytes.subarray(0, 1024).includes(0)) return null
  const text = textOf(bytes)
  const { headers, rows } = parseCsv(text, delimiterOf(text))
  return headed([headers, ...rows], numbered)
}
