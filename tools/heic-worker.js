/**
 * An iPhone's photo (HEIC), as a JPEG every browser can open.
 *
 * On its own thread: unpacking one is a second or two of solid work. The demo
 * packs both files in ahead of this; the site finds them beside it.
 */
self.onmessage = async ({ data }) => {
  try {
    if (typeof libheif === 'undefined') importScripts('libheif.js')
    const wasmBinary = self.packedHeif ?? (await (await fetch(new URL('libheif.wasm', self.location.href))).arrayBuffer())
    const heif = libheif({ wasmBinary })
    const [image] = new heif.HeifDecoder().decode(data)
    if (image === undefined) throw new Error('nothing in it')
    const width = image.get_width()
    const height = image.get_height()
    const canvas = new OffscreenCanvas(width, height)
    const pen = canvas.getContext('2d')
    const pixels = pen.createImageData(width, height)
    await new Promise((done, failed) => image.display(pixels, (drawn) => (drawn ? done() : failed(new Error('not drawn')))))
    image.free()
    pen.putImageData(pixels, 0, 0)
    self.postMessage({ jpeg: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 }) })
  } catch (cause) {
    self.postMessage({ failed: String(cause) })
  }
}
