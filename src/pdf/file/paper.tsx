/**
 * Turning what the preview draws into the pages of a PDF, on this device.
 *
 * The browser lays the page out at the width of real A4 paper, somewhere out
 * of sight, and then draws that same page as a picture through SVG. One
 * drawing of a document, never two that could disagree.
 */

import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { ReactNode } from 'react'

import { type PageText, type PdfPage, writePdf } from './pdf'

/** A4 at the 96 dots an inch CSS measures in: the page's own 1:1 width. */
const WIDTH = 794
const HEIGHT = 1123
/** 240 dots an inch: small print stays sharp, and a phone can hold it. */
const SCALE = 2.5
const QUALITY = 0.92

export interface PdfRequest {
  readonly title: string
  /** One entry per sheet. One taller than A4 runs on to another. */
  readonly sheets: readonly ReactNode[]
}

export async function makePdf({ title, sheets }: PdfRequest): Promise<Uint8Array> {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.inert = true
  host.style.cssText = `position:fixed;top:0;left:-10000px;width:${WIDTH}px;pointer-events:none`
  document.body.append(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(sheets.map((sheet, index) => <Sheet key={index}>{sheet}</Sheet>)))
    await pictures(host)
    const styles = stylesheet()
    const pages: PdfPage[] = []
    for (const sheet of [...host.children]) pages.push(...(await sheetPages(sheet as HTMLElement, styles)))
    return writePdf(title, pages)
  } finally {
    root.unmount()
    host.remove()
  }
}

const Sheet = ({ children }: { readonly children: ReactNode }) => (
  <div style={{ width: WIDTH, minHeight: HEIGHT, lineHeight: 1.5, background: '#fff' }}>{children}</div>
)

/** Every logo, photo and signature decoded, and the render they cause done. */
async function pictures(host: HTMLElement): Promise<void> {
  await document.fonts?.ready
  for (let pass = 0; pass < 2; pass += 1) {
    await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)))
    await new Promise((done) => setTimeout(done, 0))
  }
}

function stylesheet(): string {
  let css = ''
  for (const sheet of [...document.styleSheets]) {
    try {
      for (const rule of [...sheet.cssRules]) css += `${rule.cssText}\n`
    } catch {
      // Somebody else's stylesheet, from a browser extension. Not ours to read.
    }
  }
  return css
}

async function sheetPages(sheet: HTMLElement, styles: string): Promise<PdfPage[]> {
  const height = Math.max(HEIGHT, Math.ceil(sheet.getBoundingClientRect().height))
  const tops = pageTops(sheet, height)
  const picture = await draw(sheet, styles, height)
  const texts = wordsOf(sheet)

  const pages: PdfPage[] = []
  for (const [index, top] of tops.entries()) {
    const bottom = tops[index + 1] ?? height
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(WIDTH * SCALE)
    canvas.height = Math.round(HEIGHT * SCALE)
    const paint = canvas.getContext('2d')
    if (paint === null) throw new Error('This browser cannot draw the page.')
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, canvas.width, canvas.height)
    const shown = Math.min(HEIGHT, bottom - top) * SCALE
    paint.drawImage(picture, 0, top * SCALE, canvas.width, shown, 0, 0, canvas.width, shown)
    pages.push({
      jpeg: await jpegOf(canvas),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      texts: texts
        .filter((run) => run.top >= top && run.top < bottom)
        .map((run) => ({
          text: run.text,
          left: run.left / WIDTH,
          top: (run.top - top) / HEIGHT,
          width: run.width / WIDTH,
          height: run.height / HEIGHT,
        })),
    })
    // A phone holds only so many of these at once.
    canvas.width = 0
  }
  return pages
}

/** Where each page of a long sheet begins: always between two rows. */
function pageTops(sheet: HTMLElement, height: number): number[] {
  const tops = [0]
  if (height <= HEIGHT + 2) return tops
  const from = sheet.getBoundingClientRect().top
  const rows = [...sheet.querySelectorAll('tr, li')].map((row) => row.getBoundingClientRect().top - from)
  for (let top = 0; height - top > HEIGHT; ) {
    const fits = rows.filter((row) => row > top + HEIGHT / 2 && row <= top + HEIGHT)
    top = Math.floor(fits.length === 0 ? top + HEIGHT : Math.max(...fits))
    tops.push(top)
  }
  return tops
}

async function draw(sheet: HTMLElement, styles: string, height: number): Promise<HTMLImageElement> {
  const body = new XMLSerializer().serializeToString(sheet)
  const css = styles.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH * SCALE}" height="${height * SCALE}" viewBox="0 0 ${WIDTH} ${height}">` +
    `<foreignObject x="0" y="0" width="${WIDTH}" height="${height}"><style xmlns="http://www.w3.org/1999/xhtml">${css}</style>${body}</foreignObject></svg>`
  const image = new Image()
  // An address with the data in it: Safari will not let a blob's be read back.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  return image
}

/** The words, line by line, where the browser put them. */
function wordsOf(sheet: HTMLElement): PageText[] {
  const from = sheet.getBoundingClientRect()
  const runs: PageText[] = []
  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const whole = node.textContent ?? ''
    let line: { text: string; box: DOMRect } | null = null
    const flush = () => {
      if (line !== null && line.text.trim() !== '' && line.box.width > 0) {
        const { box, text } = line
        runs.push({ text, left: box.left - from.left, top: box.top - from.top, width: box.width, height: box.height })
      }
      line = null
    }
    for (const match of whole.matchAll(/\S+\s*/g)) {
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const box = range.getBoundingClientRect()
      const current = line as { text: string; box: DOMRect } | null
      if (current !== null && Math.abs(current.box.top - box.top) < 2) {
        const left = Math.min(current.box.left, box.left)
        const right = Math.max(current.box.right, box.right)
        line = { text: current.text + match[0], box: new DOMRect(left, box.top, right - left, box.height) }
      } else {
        flush()
        line = { text: match[0], box }
      }
    }
    flush()
  }
  return runs
}

const jpegOf = (canvas: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((done, fail) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) return fail(new Error('This browser cannot draw the page.'))
        void blob.arrayBuffer().then((bytes) => done(new Uint8Array(bytes)), fail)
      },
      'image/jpeg',
      QUALITY,
    )
  })
