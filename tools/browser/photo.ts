/// <reference lib="dom" />
import type { Page } from 'playwright'

/** A photograph, twelve million pixels of it, with writing on. Two that are two enquiries say different things: the same one is only kept once. */
export const cameraPhoto = (page: Page, width = 4000, height = 3000, about: readonly string[] = ['Our ref: RFQ-80600', '20 bags of cement', 'Deliver to Apapa']): Promise<string> =>
  page.evaluate(
    async ([w, h, lines]) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const pen = canvas.getContext('2d')!
      pen.fillStyle = '#ded8ca'
      pen.fillRect(0, 0, w!, h!)
      for (let i = 0; i < 60_000; i += 1) {
        pen.fillStyle = `rgba(${Math.floor(Math.random() * 90)},80,60,.12)`
        pen.fillRect(Math.random() * w!, Math.random() * h!, 9, 9)
      }
      pen.fillStyle = '#222'
      pen.font = `${h! / 24}px sans-serif`
      ;['Request for quotation', ...lines].forEach((line, at) =>
        pen.fillText(line, w! / 10, h! / 5 + (at * h!) / 6),
      )
      return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!
    },
    [width, height, about] as const,
  )
