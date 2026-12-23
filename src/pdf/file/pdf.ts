/**
 * A PDF, written here.
 *
 * Each page is one picture of the paper, exactly as the preview draws it, so
 * sixteen designs and any script come out the way they were seen. Over it lies
 * the page's text, invisible, so an account number can be selected and copied
 * and the file can be searched; and a web address on the page can be tapped.
 *
 * No library: a file of pictures and words needs six kinds of object, and
 * this works with no connection because there is nothing to fetch.
 */

/** A4 in points. */
export const PAGE_WIDTH = 595.28
export const PAGE_HEIGHT = 841.89

/** A run of words on one line. Positions are fractions of the page. */
export interface PageText {
  readonly text: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface PdfPage {
  readonly jpeg: Uint8Array
  readonly pixelWidth: number
  readonly pixelHeight: number
  readonly texts: readonly PageText[]
}

const encoder = new TextEncoder()
const n = (value: number): string => String(Math.round(value * 100) / 100)

/** UTF-16BE, which is how a PDF says any character at all. */
const hex = (text: string): string => {
  let out = 'FEFF'
  for (let i = 0; i < text.length; i += 1) out += text.charCodeAt(i).toString(16).padStart(4, '0')
  return `<${out.toUpperCase()}>`
}

/** Every Courier letter is 0.6 of its size wide, so a run can be stretched exactly. */
const COURIER = 0.6

function textLayer(texts: readonly PageText[]): string {
  return texts
    .map((run) => {
      const size = Math.max(1, run.height * PAGE_HEIGHT * 0.8)
      const letters = [...run.text].length
      const stretch = (100 * run.width * PAGE_WIDTH) / (letters * size * COURIER)
      const x = run.left * PAGE_WIDTH
      const y = PAGE_HEIGHT - (run.top + run.height * 0.8) * PAGE_HEIGHT
      // Placeholder letters; what is copied and searched is the ActualText.
      return `/Span <</ActualText ${hex(run.text)}>> BDC BT 3 Tr /F1 ${n(size)} Tf ${n(stretch)} Tz ${n(x)} ${n(y)} Td (${'x'.repeat(letters)}) Tj ET EMC`
    })
    .join('\n')
}

const ADDRESS = /https:\/\/[^\s<>()]+/g

function links(texts: readonly PageText[]): string {
  return texts
    .flatMap((run) =>
      [...run.text.matchAll(ADDRESS)].map((found) => {
        const x = run.left * PAGE_WIDTH
        const top = PAGE_HEIGHT - run.top * PAGE_HEIGHT
        const box = [x, top - run.height * PAGE_HEIGHT, x + run.width * PAGE_WIDTH, top].map(n).join(' ')
        const address = found[0].replace(/[^\x21-\x7e]/g, encodeURIComponent).replace(/[\\()]/g, '\\$&')
        return `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${box}]/A<</S/URI/URI(${address})>>>>`
      }),
    )
    .join('')
}

export function writePdf(title: string, pages: readonly PdfPage[]): Uint8Array {
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const put = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk
    parts.push(bytes)
    length += bytes.length
  }
  const object = (id: number, dictionary: string, stream?: Uint8Array) => {
    offsets[id] = length
    put(`${id} 0 obj\n${dictionary}\n`)
    if (stream !== undefined) {
      put('stream\n')
      put(stream)
      put('\nendstream\n')
    }
    put('endobj\n')
  }

  const FIRST = 5
  const pageId = (index: number) => FIRST + index * 3

  put('%PDF-1.7\n')
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
  object(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>>>>')
  object(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}]>>`)
  object(3, '<</Type/Font/Subtype/Type1/BaseFont/Courier>>')
  object(4, `<</Title ${hex(title)}/Producer(DocFlow)>>`)

  pages.forEach((page, index) => {
    const id = pageId(index)
    const content = encoder.encode(
      `q ${PAGE_WIDTH} 0 0 ${PAGE_HEIGHT} 0 0 cm /Im Do Q\n${textLayer(page.texts)}`,
    )
    object(
      id,
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}]/Resources<</Font<</F1 3 0 R>>/XObject<</Im ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R/Annots[${links(page.texts)}]>>`,
    )
    object(
      id + 1,
      `<</Type/XObject/Subtype/Image/Width ${page.pixelWidth}/Height ${page.pixelHeight}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${page.jpeg.length}>>`,
      page.jpeg,
    )
    object(id + 2, `<</Length ${content.length}>>`, content)
  })

  const start = length
  const count = FIRST + pages.length * 3
  put(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let id = 1; id < count; id += 1) put(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<</Size ${count}/Root 1 0 R/Info 4 0 R>>\nstartxref\n${start}\n%%EOF\n`)

  const out = new Uint8Array(length)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
